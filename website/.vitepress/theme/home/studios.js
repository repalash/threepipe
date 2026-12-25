// Slider values stay with each exhibit when switching models.
export const studios = {
    courtyard: {name: 'Courtyard', control: 'Time of day', value: 0.66, floor: 0x614b34},
    lamp: {name: 'Mushroom lamp', control: 'Brightness', value: 0.82, floor: 0x5b241b},
    coupe: {name: 'Silver coupe', control: 'Studio angle', value: 0.45, floor: 0x909eac},
    pagoda: {name: 'Pagoda', control: 'Lanterns', value: 0.8, floor: 0x233249},
    copper: {name: 'Copper', control: 'Roughness', value: 0.17, floor: 0x9b4523},
    olive: {name: 'Olive tree', control: 'Light angle', value: 0.64, floor: 0xa19478},
}

export function lightStudio(name, value, model, scene, sky, sun) {
    const angle = (value - 0.5) * Math.PI
    const lantern = name === 'pagoda'
    const olive = name === 'olive'
    const rotate = name === 'coupe' || olive
    scene.environmentRotation.y = rotate ? angle : 0
    scene.environmentIntensity = lantern ? 0.29 : olive ? 0.85 : 0.65
    sky.intensity = lantern ? 0.18 : 0.39
    sky.color.set(lantern ? 0x91aeff : 0xfff8ec)
    sun.color.set(lantern ? 0xa6c2ff : olive ? 0xffe3ae : 0xfff6ec)
    sun.intensity = olive ? 3 : lantern ? 0.6 : 1.35
    // DirectionalLight2 parents its target, so rotate the key with the HDR.
    sun.rotation.y = rotate ? (value - studios[name].value) * Math.PI : 0
    if (name === 'lamp' || lantern) {
        const material = model.getObjectByName(lantern ? 'Paper' : 'Opal')?.material
        if (material) material.emissiveIntensity = value * (lantern ? 2 : 5)
    } else if (name === 'copper') {
        model.traverse(({material}) => {
            if (material?.name === 'Hammered rose copper') material.roughness = value
        })
    }
}
