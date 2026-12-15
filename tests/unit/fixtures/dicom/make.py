# Makes the DICOM test files with pydicom: pip install pydicom SimpleITK numpy, then python3 make.py in this folder.
# expect.json holds what ITK (SimpleITK's GDCM series reader) reads from each series, or for multi-frame files the
# geometry the file states: the reference for tests/unit/volume-dicom.test.ts.
import json
import os
import shutil

import numpy as np
import pydicom
import SimpleITK as sitk
from pydicom.dataset import Dataset, FileMetaDataset
from pydicom.uid import (ExplicitVRLittleEndian, ImplicitVRLittleEndian, DeflatedExplicitVRLittleEndian, RLELossless,
                         CTImageStorage, EnhancedCTImageStorage, generate_uid)

rng = np.random.default_rng(3)
out = {}
NX, NY, NZ = 12, 10, 6


def base(sop_class, uid_series, syntax):
    ds = Dataset()
    ds.file_meta = FileMetaDataset()
    ds.file_meta.MediaStorageSOPClassUID = sop_class
    ds.file_meta.MediaStorageSOPInstanceUID = generate_uid()
    ds.file_meta.TransferSyntaxUID = syntax
    ds.SOPClassUID = sop_class
    ds.SOPInstanceUID = ds.file_meta.MediaStorageSOPInstanceUID
    ds.StudyInstanceUID = '1.2.3.4'
    ds.SeriesInstanceUID = uid_series
    ds.Modality = 'CT'
    ds.PatientName = 'Test^Phantom'
    ds.Rows, ds.Columns = NY, NX
    ds.SamplesPerPixel = 1
    ds.PhotometricInterpretation = 'MONOCHROME2'
    return ds


def series(folder, volume, iop, origin, spacing, thickness, syntax, signed=False, slope=1.0, inter=-1024.0, mono1=False, bits_stored=16):
    """volume: z, y, x stored values. Slices written in shuffled order, names without extension."""
    os.makedirs(folder, exist_ok=True)
    uid = generate_uid()
    row, col = np.array(iop[:3]), np.array(iop[3:])
    normal = np.cross(row, col)
    order = rng.permutation(volume.shape[0])
    for n, k in enumerate(order):
        ds = base(CTImageStorage, uid, ImplicitVRLittleEndian if syntax == RLELossless else syntax)
        ds.InstanceNumber = int(k) + 1
        ds.ImageOrientationPatient = [float(x) for x in iop]
        ds.ImagePositionPatient = [float(x) for x in np.array(origin) + normal * thickness * k]
        ds.PixelSpacing = [spacing[1], spacing[0]]  # row spacing (between rows, y), column spacing (x)
        ds.SliceThickness = thickness
        ds.BitsAllocated, ds.BitsStored, ds.HighBit = 16, bits_stored, bits_stored - 1
        ds.PixelRepresentation = 1 if signed else 0
        ds.RescaleSlope, ds.RescaleIntercept = slope, inter
        if mono1: ds.PhotometricInterpretation = 'MONOCHROME1'
        arr = volume[k].astype(np.int16 if signed else np.uint16)
        ds.PixelData = arr.tobytes()
        if syntax == RLELossless:
            ds.compress(RLELossless, arr)
        name = os.path.join(folder, 'IM%04d' % n)
        ds.save_as(name, enforce_file_format=True)
    # the reference: ITK's series reader (GDCM sorts the slices by position)
    reader = sitk.ImageSeriesReader()
    files = reader.GetGDCMSeriesFileNames(folder)
    reader.SetFileNames(files)
    im = reader.Execute()
    a = sitk.GetArrayFromImage(im).astype(np.float64)  # z, y, x, rescaled
    d = np.array(im.GetDirection()).reshape(3, 3)
    out[folder] = {'size': list(im.GetSize()), 'spacing': list(im.GetSpacing()), 'origin': list(im.GetOrigin()),
                   'direction': d.tolist(), 'min': float(a.min()), 'max': float(a.max()), 'v': float(a[2, 3, 4]),
                   'idx': 4 + 3 * NX + 2 * NX * NY}


vol = rng.integers(0, 3000, (NZ, NY, NX))
th = 0.35
iop = [np.cos(th), np.sin(th), 0, 0, 0, -1]  # oblique: rows turn in the axial plane, columns go down (a coronal-like stack)
series('ct', vol, iop, [-20.5, 10.25, 30.0], (0.7, 0.8), 1.5, ExplicitVRLittleEndian)
series('ct_rle', vol, [1, 0, 0, 0, 1, 0], [0, 0, 0], (0.5, 0.5), 2.0, RLELossless)
series('ct_deflate', vol, [1, 0, 0, 0, 1, 0], [5, 6, 7], (1.0, 1.0), 1.0, DeflatedExplicitVRLittleEndian)
series('ct_signed12', rng.integers(-2000, 2000, (NZ, NY, NX)), [1, 0, 0, 0, 1, 0], [0, 0, 0], (1, 1), 1, ImplicitVRLittleEndian,
       signed=True, slope=0.5, inter=10.0, bits_stored=12)
mono = rng.integers(0, 1000, (NZ, NY, NX))
series('mono1', mono, [1, 0, 0, 0, 1, 0], [0, 0, 0], (1, 1), 1, ExplicitVRLittleEndian, inter=0.0, mono1=True)
# MONOCHROME1 means low values are white: ITK keeps the stored values, we invert them (as viewers do); store both
out['mono1']['raw_max'] = float(mono.max())

# a folder with two series: two volumes
shutil.rmtree('two', ignore_errors=True)
series('two/a', vol[:3], [1, 0, 0, 0, 1, 0], [0, 0, 0], (1, 1), 1, ExplicitVRLittleEndian)
series('two/b', vol[:4], [0, 1, 0, 0, 0, -1], [0, 0, 0], (1, 1), 2, ExplicitVRLittleEndian)

# Enhanced CT multi-frame: shared pixel measures and orientation, a plane position per frame (frames unordered)
ds = base(EnhancedCTImageStorage, generate_uid(), ExplicitVRLittleEndian)
ds.NumberOfFrames = NZ
ds.BitsAllocated, ds.BitsStored, ds.HighBit, ds.PixelRepresentation = 16, 16, 15, 0
shared = Dataset()
pm = Dataset(); pm.PixelSpacing = [0.9, 0.6]; pm.SliceThickness = 1.25
po = Dataset(); po.ImageOrientationPatient = [1, 0, 0, 0, 1, 0]
pt = Dataset(); pt.RescaleSlope = 2; pt.RescaleIntercept = -100; pt.RescaleType = 'HU'
shared.PixelMeasuresSequence = [pm]; shared.PlaneOrientationSequence = [po]; shared.PixelValueTransformationSequence = [pt]
ds.SharedFunctionalGroupsSequence = [shared]
frames = rng.permutation(NZ)
per = []
for k in frames:
    f = Dataset(); pp = Dataset(); pp.ImagePositionPatient = [1.0, 2.0, 3.0 + 1.25 * float(k)]; f.PlanePositionSequence = [pp]
    per.append(f)
ds.PerFrameFunctionalGroupsSequence = per
ds.PixelData = np.stack([vol[k] for k in frames]).astype(np.uint16).tobytes()
ds.save_as('enhanced.dcm', enforce_file_format=True)
a = vol.astype(np.float64) * 2 - 100
out['enhanced.dcm'] = {'size': [NX, NY, NZ], 'spacing': [0.6, 0.9, 1.25], 'origin': [1.0, 2.0, 3.0],
                       'direction': np.eye(3).tolist(), 'min': float(a.min()), 'max': float(a.max()), 'v': float(a[2, 3, 4]),
                       'idx': 4 + 3 * NX + 2 * NX * NY}

# Enhanced multi-frame over time: 3 positions x 2 time points, TemporalPositionIndex (UL) in each frame's
# FrameContentSequence; at the first position the time points are stored in the other order, so matching frames by
# their order mixes them. Each frame holds 100 * t + position.
ds = base(EnhancedCTImageStorage, generate_uid(), ExplicitVRLittleEndian)
order = [(0, 2), (0, 1), (1, 1), (1, 2), (2, 1), (2, 2)]  # (position, time point)
ds.NumberOfFrames = len(order)
ds.BitsAllocated, ds.BitsStored, ds.HighBit, ds.PixelRepresentation = 16, 16, 15, 0
shared = Dataset()
pm = Dataset(); pm.PixelSpacing = [1, 1]; pm.SliceThickness = 2
po = Dataset(); po.ImageOrientationPatient = [1, 0, 0, 0, 1, 0]
shared.PixelMeasuresSequence = [pm]; shared.PlaneOrientationSequence = [po]
ds.SharedFunctionalGroupsSequence = [shared]
per = []
for pos, t in order:
    f = Dataset()
    pp = Dataset(); pp.ImagePositionPatient = [0.0, 0.0, 2.0 * pos]; f.PlanePositionSequence = [pp]
    fc = Dataset(); fc.TemporalPositionIndex = t; f.FrameContentSequence = [fc]
    per.append(f)
ds.PerFrameFunctionalGroupsSequence = per
ds.PixelData = np.stack([np.full((NY, NX), 100 * t + pos) for pos, t in order]).astype(np.uint16).tobytes()
ds.save_as('enhanced_time.dcm', enforce_file_format=True)
# not read by ITK (one volume per file there): the test checks the values of each time point
assert pydicom.dcmread('enhanced_time.dcm').PerFrameFunctionalGroupsSequence[0].FrameContentSequence[0]['TemporalPositionIndex'].VR == 'UL'

# RT Dose multi-frame: the plane positions from the GridFrameOffsetVector (PS3.3 C.8.8.3.2), the standard's example:
# origin (4, 5, 6), planes at z 6, 8, 10, given relative ([0, 2, 4], option a) and as patient z ([6, 8, 10], option b,
# only with the orientation (1, 0, 0, 0, 1, 0)). Each frame holds its plane number. rtdose_scaled.dcm: the dose is the
# stored value times DoseGridScaling (C.8.8.3), 10000 * (plane + 1) stored with 0.001 is 10, 20, 30 Gy.
from pydicom.uid import RTDoseStorage
for name, offsets, scaling, stored in [('rtdose_rel.dcm', [0.0, 2.0, 4.0], None, [0, 1, 2]), ('rtdose_abs.dcm', [6.0, 8.0, 10.0], None, [0, 1, 2]),
                                       ('rtdose_scaled.dcm', [0.0, 2.0, 4.0], 0.001, [10000, 20000, 30000])]:
    ds = base(RTDoseStorage, generate_uid(), ExplicitVRLittleEndian)
    ds.Modality = 'RTDOSE'
    ds.NumberOfFrames = 3
    ds.FrameIncrementPointer = 0x3004000C
    ds.BitsAllocated, ds.BitsStored, ds.HighBit, ds.PixelRepresentation = 16, 16, 15, 0
    ds.ImagePositionPatient = [4.0, 5.0, 6.0]
    ds.ImageOrientationPatient = [1, 0, 0, 0, 1, 0]
    ds.PixelSpacing = [1, 1]
    ds.GridFrameOffsetVector = offsets
    if scaling is not None:
        ds.DoseUnits, ds.DoseType, ds.DoseSummationType, ds.DoseGridScaling = 'GY', 'PHYSICAL', 'PLAN', scaling
    ds.PixelData = np.stack([np.full((NY, NX), v) for v in stored]).astype(np.uint16).tobytes()
    ds.save_as(name, enforce_file_format=True)

# the same CT series in the compressed lossless transfer syntaxes, written by GDCM (pip install python-gdcm): the
# browser test decodes them with the codecs fetched on demand and compares with 'ct'
try:
    import gdcm
    for folder, syntax in [('ct_jpegll', gdcm.TransferSyntax.JPEGLosslessProcess14_1), ('ct_jpegls', gdcm.TransferSyntax.JPEGLSLossless),
                           ('ct_j2k', gdcm.TransferSyntax.JPEG2000Lossless)]:
        os.makedirs(folder, exist_ok=True)
        for name in sorted(os.listdir('ct')):
            r = gdcm.ImageReader()
            r.SetFileName(os.path.join('ct', name))
            assert r.Read()
            change = gdcm.ImageChangeTransferSyntax()
            change.SetTransferSyntax(gdcm.TransferSyntax(syntax))
            change.SetInput(r.GetImage())
            assert change.Change()
            w = gdcm.ImageWriter()
            w.SetFileName(os.path.join(folder, name))
            w.SetFile(r.GetFile())
            w.SetImage(change.GetOutput())
            assert w.Write()
        out[folder] = out['ct']
except ImportError:
    print('python-gdcm is not installed: no compressed series')

json.dump(out, open('expect.json', 'w'), indent=1)
print(json.dumps({k: (v['size'], v['spacing']) for k, v in out.items()}))
