/**
 * Selection: flags, propagation and flushing.
 *
 * Ported from `source/blender/bmesh/intern/bmesh_marking.cc`. Selection in BMesh is not a set held
 * off to the side; it is a flag on each element, with rules that keep the three domains consistent.
 * Those rules are what make "select a face, switch to vertex mode, and its corners are selected" work.
 *
 * Two directions, and they are not symmetric:
 * - **Propagation**, on every individual set. Selecting an edge selects both its vertices.
 *   Deselecting one only deselects a vertex if no other selected edge still uses it, and only when
 *   vertex mode is off. {@link edgeSelectSet}, {@link faceSelectSet}.
 * - **Flushing**, done once after a batch. Upward: an edge becomes selected exactly when both its
 *   vertices are, and a face exactly when all its edges are. Downward runs only on a mode change.
 *   {@link selectFlush}, {@link selectFlushMode}.
 *
 * Hidden elements are never selectable, and every entry point checks that first.
 */

import {BMEdge, BMElemAny, BMFace, BMVert} from './types'
import {BMesh} from './BMesh'
import {diskEdges, radialLoops} from './structure'
import {ElemFlag, SelectMode, SelectModeMask} from '../constants'

/** Is some edge other than `eSkip`, using `v`, selected? Blender's `bm_vert_is_edge_select_any_other`. */
function vertHasOtherSelectedEdge(v: BMVert, eSkip: BMEdge): boolean {
    for (const e of diskEdges(v)) {
        if (e !== eSkip && (e.hflag & ElemFlag.Select)) return true
    }
    return false
}

/** Is some face other than `fSkip`, using `e`, selected? Blender's `bm_edge_is_face_select_any_other`. */
function edgeHasOtherSelectedFace(e: BMEdge, fSkip: BMFace): boolean {
    for (const l of radialLoops(e)) {
        if (l.f !== fSkip && (l.f.hflag & ElemFlag.Select)) return true
    }
    return false
}

/** Select or deselect a vertex. Port of `BM_vert_select_set`. */
export function vertSelectSet(bm: BMesh, v: BMVert, select: boolean): void {
    if (v.hflag & ElemFlag.Hidden) return
    if (select) {
        if (!(v.hflag & ElemFlag.Select)) {
            v.hflag |= ElemFlag.Select
            bm.totvertsel++
        }
    } else if (v.hflag & ElemFlag.Select) {
        v.hflag &= ~ElemFlag.Select
        bm.totvertsel--
    }
}

/**
 * Select or deselect an edge, propagating to its vertices.
 *
 * Port of `BM_edge_select_set`. Deselecting is the subtle half: outside vertex mode a vertex survives
 * if another selected edge still uses it, so dragging a selection off one edge does not punch holes in
 * a neighbouring one.
 */
export function edgeSelectSet(bm: BMesh, e: BMEdge, select: boolean): void {
    if (e.hflag & ElemFlag.Hidden) return

    if (select) {
        if (!(e.hflag & ElemFlag.Select)) {
            e.hflag |= ElemFlag.Select
            bm.totedgesel++
        }
        vertSelectSet(bm, e.v1, true)
        vertSelectSet(bm, e.v2, true)
        return
    }

    if (e.hflag & ElemFlag.Select) {
        e.hflag &= ~ElemFlag.Select
        bm.totedgesel--
    }

    if ((bm.selectMode & SelectMode.Vertex) === 0) {
        for (const v of [e.v1, e.v2]) {
            if (!vertHasOtherSelectedEdge(v, e)) vertSelectSet(bm, v, false)
        }
    } else {
        vertSelectSet(bm, e.v1, false)
        vertSelectSet(bm, e.v2, false)
    }
}

/**
 * Select or deselect a face, propagating to its edges and vertices.
 *
 * Port of `BM_face_select_set`. As with edges, deselecting keeps an edge alive when another selected
 * face still uses it.
 */
export function faceSelectSet(bm: BMesh, f: BMFace, select: boolean): void {
    if (f.hflag & ElemFlag.Hidden) return

    if (select) {
        if (!(f.hflag & ElemFlag.Select)) {
            f.hflag |= ElemFlag.Select
            bm.totfacesel++
        }
        for (const l of f.eachLoop()) {
            vertSelectSet(bm, l.v, true)
            if (l.e) edgeSelectSet(bm, l.e, true)
        }
        return
    }

    if (f.hflag & ElemFlag.Select) {
        f.hflag &= ~ElemFlag.Select
        bm.totfacesel--
    }

    for (const l of f.eachLoop()) {
        if (!l.e) continue
        if (!edgeHasOtherSelectedFace(l.e, f)) {
            edgeSelectSet(bm, l.e, false)
        }
    }
}

/** Dispatch on element type. Port of `BM_elem_select_set`. */
export function elemSelectSet(bm: BMesh, elem: BMElemAny, select: boolean): void {
    if (elem instanceof BMVert) vertSelectSet(bm, elem, select)
    else if (elem instanceof BMEdge) edgeSelectSet(bm, elem, select)
    else if (elem instanceof BMFace) faceSelectSet(bm, elem, select)
    // Loops carry no selection of their own; they follow their vertex and face.
}

/** Set the flag without touching neighbours or counters' consistency rules. Use inside flush only. */
function rawSelectSet(elem: BMVert | BMEdge | BMFace, select: boolean): boolean {
    const was = (elem.hflag & ElemFlag.Select) !== 0
    if (select) elem.hflag |= ElemFlag.Select
    else elem.hflag &= ~ElemFlag.Select
    return was !== select
}

/**
 * Flush selection upward: an edge becomes selected exactly when both its vertices are, and a face
 * exactly when all its edges are.
 *
 * Port of the upward half of `BM_mesh_select_mode_flush_ex`. Call once after a batch of vertex-level
 * changes rather than per element.
 */
export function selectFlush(bm: BMesh): void {
    selectFlushUp(bm, SelectMode.Vertex)
}

/**
 * The upward half of `BM_mesh_select_mode_flush_ex` for a select mode: vertices to edges only in vertex mode
 * (`bm_mesh_select_mode_flush_vert_to_edge`), edges to faces in vertex or edge mode
 * (`bm_mesh_select_mode_flush_edge_to_face`), nothing in face mode. The mode's own domain is never rebuilt
 * from the one below it.
 */
function selectFlushUp(bm: BMesh, mode: SelectModeMask): void {
    if (mode & SelectMode.Vertex) {
        for (const e of bm.edges) {
            const ok = !(e.hflag & ElemFlag.Hidden)
                && (e.v1.hflag & ElemFlag.Select) !== 0
                && (e.v2.hflag & ElemFlag.Select) !== 0
            if (rawSelectSet(e, ok)) bm.totedgesel += ok ? 1 : -1
        }
    }
    if (!(mode & (SelectMode.Vertex | SelectMode.Edge))) return
    for (const f of bm.faces) {
        let ok = !(f.hflag & ElemFlag.Hidden)
        if (ok) {
            for (const l of f.eachLoop()) {
                if (!l.e || !(l.e.hflag & ElemFlag.Select)) {
                    ok = false
                    break
                }
            }
        }
        if (rawSelectSet(f, ok)) bm.totfacesel += ok ? 1 : -1
    }
}

/** `BM_edge_select_set_noflush`: the edge alone, never a hidden one. */
function edgeSelectSetNoflush(bm: BMesh, e: BMEdge, select: boolean): void {
    if (e.hflag & ElemFlag.Hidden) return
    if (rawSelectSet(e, select)) bm.totedgesel += select ? 1 : -1
}

/**
 * `bm_mesh_select_mode_flush_edge_to_vert`: the vertices of unselected edges are deselected, then, if any edge is
 * selected, the vertices of the selected ones are selected again. Hidden edges are skipped, and a vertex no visible
 * edge uses (a loose one) keeps its selection.
 */
function selectFlushEdgeToVert(bm: BMesh): void {
    let anySelect = false
    for (const e of bm.edges) {
        if (e.hflag & ElemFlag.Hidden) continue
        if (e.hflag & ElemFlag.Select) {
            anySelect = true
        } else {
            vertSelectSet(bm, e.v1, false)
            vertSelectSet(bm, e.v2, false)
        }
    }
    if (!anySelect) return
    for (const e of bm.edges) {
        if (e.hflag & ElemFlag.Hidden) continue
        if (e.hflag & ElemFlag.Select) {
            vertSelectSet(bm, e.v1, true)
            vertSelectSet(bm, e.v2, true)
        }
    }
}

/**
 * `bm_mesh_select_mode_flush_face_to_vert_and_edge`: the same from faces down to their vertices and edges. Loose
 * edges and vertices keep their selection.
 */
function selectFlushFaceToVertAndEdge(bm: BMesh): void {
    let anySelect = false
    for (const f of bm.faces) {
        if (f.hflag & ElemFlag.Hidden) continue
        if (f.hflag & ElemFlag.Select) {
            anySelect = true
        } else {
            for (const l of f.eachLoop()) {
                vertSelectSet(bm, l.v, false)
                if (l.e) edgeSelectSetNoflush(bm, l.e, false)
            }
        }
    }
    if (!anySelect) return
    for (const f of bm.faces) {
        if (f.hflag & ElemFlag.Hidden) continue
        if (f.hflag & ElemFlag.Select) {
            for (const l of f.eachLoop()) {
                vertSelectSet(bm, l.v, true)
                if (l.e) edgeSelectSetNoflush(bm, l.e, true)
            }
        }
    }
}

/**
 * Flush downward from the mode's lowest domain, then upward.
 *
 * Port of `BM_mesh_select_mode_flush_ex` with `BMSelectFlushFlag::Down`. The lowest domain the mode includes is the
 * authoritative one, as in Blender: with vertex mode on (alone or combined) nothing flushes down; else with edge mode
 * on the edges flush down to their vertices; else (face mode alone) the faces flush down to their edges and
 * vertices. Then the usual upward flush, and the history drops what is no longer selected.
 */
export function selectFlushMode(bm: BMesh): void {
    const mode = bm.selectMode
    if (mode & SelectMode.Vertex) {
        // Pass.
    } else if (mode & SelectMode.Edge) {
        selectFlushEdgeToVert(bm)
    } else if (mode & SelectMode.Face) {
        selectFlushFaceToVertAndEdge(bm)
    }
    selectFlushUp(bm, mode)
    selectHistoryValidate(bm)
}

/**
 * `BM_mesh_select_flush_from_verts(bm, true)`: select every visible edge whose vertices are both selected and every
 * visible face whose vertices all are. It only adds to the selection.
 */
function selectFlushFromVertsSelect(bm: BMesh): void {
    for (const e of bm.edges) {
        if (e.hflag & ElemFlag.Hidden) continue
        if ((e.v1.hflag & ElemFlag.Select) && (e.v2.hflag & ElemFlag.Select) && rawSelectSet(e, true)) bm.totedgesel++
    }
    for (const f of bm.faces) {
        if (f.hflag & ElemFlag.Hidden) continue
        let ok = true
        for (const l of f.eachLoop()) {
            if (!(l.v.hflag & ElemFlag.Select)) {
                ok = false
                break
            }
        }
        if (ok && rawSelectSet(f, true)) bm.totfacesel++
    }
}

/**
 * Change the select mode, converting the existing selection to it.
 *
 * Port of `EDBM_selectmode_set` (`editors/mesh/editmesh_select.cc`). History entries whose type
 * the new mode cannot represent are dropped, as Blender's `edbm_strip_selections` does.
 */
export function selectModeSet(bm: BMesh, mode: SelectModeMask): void {
    if (mode === 0) throw new Error('mesh-kernel: select mode must include at least one domain')
    bm.selectMode = mode
    bm.selectHistory = bm.selectHistory.filter(h => {
        if (h.elem instanceof BMVert) return (mode & SelectMode.Vertex) !== 0
        if (h.elem instanceof BMEdge) return (mode & SelectMode.Edge) !== 0
        return (mode & SelectMode.Face) !== 0
    })
    if (bm.totvertsel === 0 && bm.totedgesel === 0 && bm.totfacesel === 0) return

    // The lowest domain the new mode includes rebuilds the ones above it; with combined modes the selection in that
    // domain is kept as it is.
    if (mode & SelectMode.Vertex) {
        if (bm.totvertsel) selectFlushFromVertsSelect(bm)
    } else if (mode & SelectMode.Edge) {
        // Deselect vertices, and select again based on edge select.
        for (const v of bm.verts) vertSelectSet(bm, v, false)
        if (bm.totedgesel) {
            for (const e of bm.edges) if (e.hflag & ElemFlag.Select) edgeSelectSet(bm, e, true)
            // Selects faces based on edge status (`EDBM_selectmode_flush`).
            selectFlushUp(bm, mode)
            selectHistoryValidate(bm)
        }
    } else if (mode & SelectMode.Face) {
        // Deselect edges, and select again based on face select.
        for (const e of bm.edges) edgeSelectSet(bm, e, false)
        if (bm.totfacesel) {
            for (const f of bm.faces) if (f.hflag & ElemFlag.Select) faceSelectSet(bm, f, true)
        }
    }
}

/** Select every visible element. Port of the `SELECT` branch of `MESH_OT_select_all`. */
export function selectAll(bm: BMesh): void {
    for (const v of bm.verts) if (!(v.hflag & ElemFlag.Hidden)) vertSelectSet(bm, v, true)
    selectFlush(bm)
}

/** Deselect everything, including the history. */
export function selectNone(bm: BMesh): void {
    for (const v of bm.verts) if (rawSelectSet(v, false)) bm.totvertsel--
    for (const e of bm.edges) if (rawSelectSet(e, false)) bm.totedgesel--
    for (const f of bm.faces) if (rawSelectSet(f, false)) bm.totfacesel--
    bm.selectHistory = []
}

/**
 * Invert the selection within the mode's authoritative domain, then flush.
 * Hidden elements stay deselected.
 */
export function selectInvert(bm: BMesh): void {
    // `EDBM_select_swap` inverts the lowest domain the mode includes: vertices, else edges, else faces.
    if (bm.selectMode & SelectMode.Vertex) {
        const wanted = [...bm.verts].filter(v => !(v.hflag & ElemFlag.Hidden) && !(v.hflag & ElemFlag.Select))
        selectNone(bm)
        for (const v of wanted) vertSelectSet(bm, v, true)
    } else if (bm.selectMode & SelectMode.Edge) {
        const wanted = [...bm.edges].filter(e => !(e.hflag & ElemFlag.Hidden) && !(e.hflag & ElemFlag.Select))
        selectNone(bm)
        for (const e of wanted) edgeSelectSet(bm, e, true)
    } else {
        const wanted = [...bm.faces].filter(f => !(f.hflag & ElemFlag.Hidden) && !(f.hflag & ElemFlag.Select))
        selectNone(bm)
        for (const f of wanted) faceSelectSet(bm, f, true)
    }
    // EDBM_select_swap then EDBM_selectmode_flush: up from the mode's domain only.
    selectFlushUp(bm, bm.selectMode)
}

/** Recount the selection counters from scratch. For tests and after bulk flag edits. */
export function selectCountsRecalc(bm: BMesh): void {
    let v = 0, e = 0, f = 0
    for (const x of bm.verts) if (x.hflag & ElemFlag.Select) v++
    for (const x of bm.edges) if (x.hflag & ElemFlag.Select) e++
    for (const x of bm.faces) if (x.hflag & ElemFlag.Select) f++
    bm.totvertsel = v
    bm.totedgesel = e
    bm.totfacesel = f
}

// region selection history

/** Append to the history, making the element active. Port of `BM_select_history_store`. */
export function selectHistoryStore(bm: BMesh, elem: BMVert | BMEdge | BMFace): void {
    selectHistoryRemove(bm, elem)
    bm.selectHistory.push({elem})
}

export function selectHistoryRemove(bm: BMesh, elem: BMVert | BMEdge | BMFace): void {
    const i = bm.selectHistory.findIndex(h => h.elem === elem)
    if (i >= 0) bm.selectHistory.splice(i, 1)
}

/** Drop history entries that are no longer selected. Port of `BM_select_history_validate`. */
export function selectHistoryValidate(bm: BMesh): void {
    bm.selectHistory = bm.selectHistory.filter(h => (h.elem.hflag & ElemFlag.Select) !== 0)
}

/** The active element: the last history entry. Port of `BM_select_history_active_get`. */
export function selectHistoryActive(bm: BMesh): BMVert | BMEdge | BMFace | null {
    return bm.selectHistory.length ? bm.selectHistory[bm.selectHistory.length - 1].elem : null
}

// endregion

// region hiding

/**
 * Set or clear an element's hidden flag. An element that becomes hidden is also deselected, so the counters never
 * count a hidden element: the kernel keeps "hidden elements are never selected" (Blender deselects only the element
 * being hidden, in `_bm_elem_hide_set`).
 */
function hiddenSet(bm: BMesh, elem: BMVert | BMEdge | BMFace, hide: boolean): void {
    if (hide) {
        if (rawSelectSet(elem, false)) {
            if (elem instanceof BMVert) bm.totvertsel--
            else if (elem instanceof BMEdge) bm.totedgesel--
            else bm.totfacesel--
        }
        elem.hflag |= ElemFlag.Hidden
    } else {
        elem.hflag &= ~ElemFlag.Hidden
    }
}

/** `vert_flush_hide_set`: hidden exactly when none of its edges is visible. */
function vertFlushHide(bm: BMesh, v: BMVert): void {
    let visible = false
    for (const e of diskEdges(v)) {
        if (!(e.hflag & ElemFlag.Hidden)) {
            visible = true
            break
        }
    }
    hiddenSet(bm, v, !visible)
}

/** `edge_flush_hide_set`: hidden exactly when none of its faces is visible. */
function edgeFlushHide(bm: BMesh, e: BMEdge): void {
    let visible = false
    for (const l of radialLoops(e)) {
        if (!(l.f.hflag & ElemFlag.Hidden)) {
            visible = true
            break
        }
    }
    hiddenSet(bm, e, !visible)
}

/**
 * Hide or show a vertex, its edges and their faces. Port of `BM_vert_hide_set`, deselecting the vertex first as
 * `_bm_elem_hide_set` does.
 */
export function vertHideSet(bm: BMesh, v: BMVert, hide: boolean): void {
    if (hide) vertSelectSet(bm, v, false)
    hiddenSet(bm, v, hide)
    for (const e of diskEdges(v)) {
        hiddenSet(bm, e, hide)
        for (const l of radialLoops(e)) hiddenSet(bm, l.f, hide)
    }
}

/**
 * Hide or show an edge and its faces. Port of `BM_edge_hide_set`, deselecting the edge first as `_bm_elem_hide_set`
 * does. Hiding also hides each end vertex no visible edge still uses; showing shows both.
 */
export function edgeHideSet(bm: BMesh, e: BMEdge, hide: boolean): void {
    if (hide) edgeSelectSet(bm, e, false)
    for (const l of radialLoops(e)) hiddenSet(bm, l.f, hide)
    hiddenSet(bm, e, hide)
    if (hide) {
        vertFlushHide(bm, e.v1)
        vertFlushHide(bm, e.v2)
    } else {
        hiddenSet(bm, e.v1, false)
        hiddenSet(bm, e.v2, false)
    }
}

/**
 * Hide or show a face. Port of `BM_face_hide_set`, deselecting the face first as `_bm_elem_hide_set` does. Hiding
 * also hides each of its edges no visible face still uses, then each of its vertices no visible edge still uses, so
 * geometry shared with a visible face stays visible; showing shows all of its edges and vertices.
 */
export function faceHideSet(bm: BMesh, f: BMFace, hide: boolean): void {
    if (hide) faceSelectSet(bm, f, false)
    hiddenSet(bm, f, hide)
    if (hide) {
        for (const l of f.eachLoop()) if (l.e) edgeFlushHide(bm, l.e)
        for (const l of f.eachLoop()) vertFlushHide(bm, l.v)
    } else {
        for (const l of f.eachLoop()) {
            if (l.e) hiddenSet(bm, l.e, false)
            hiddenSet(bm, l.v, false)
        }
    }
}

/**
 * Unhide everything and select what was revealed, nothing else. Port of `EDBM_mesh_reveal`
 * (`editmesh_utils.cc`): it remembers what was hidden (`BM_ELEM_HIDDEN` into `BM_ELEM_TAG`), reveals everything, then
 * sets the selection of the remembered elements in each domain the select mode includes, and flushes the select
 * mode. Visible geometry keeps its selection. Returns false, changing nothing, when nothing was hidden. The UV-select
 * sync block is not ported: the kernel has no UV selection.
 */
export function revealAll(bm: BMesh, select = true): boolean {
    const verts = [...bm.verts].filter(v => v.hflag & ElemFlag.Hidden)
    const edges = [...bm.edges].filter(e => e.hflag & ElemFlag.Hidden)
    const faces = [...bm.faces].filter(f => f.hflag & ElemFlag.Hidden)
    if (!verts.length && !edges.length && !faces.length) return false

    for (const v of verts) v.hflag &= ~ElemFlag.Hidden
    for (const e of edges) e.hflag &= ~ElemFlag.Hidden
    for (const f of faces) f.hflag &= ~ElemFlag.Hidden

    if (bm.selectMode & SelectMode.Vertex) for (const v of verts) vertSelectSet(bm, v, select)
    if (bm.selectMode & SelectMode.Edge) for (const e of edges) edgeSelectSet(bm, e, select)
    if (bm.selectMode & SelectMode.Face) for (const f of faces) faceSelectSet(bm, f, select)
    selectFlushMode(bm)
    return true
}

// endregion

/**
 * Every selected element of the mode's authoritative domain: the lowest one the mode includes (vertices, else edges,
 * else faces), as `selectModeSet` and `selectFlushMode` treat it.
 */
export function selectedElements(bm: BMesh): (BMVert | BMEdge | BMFace)[] {
    if (bm.selectMode & SelectMode.Vertex) return [...bm.verts].filter(v => v.hflag & ElemFlag.Select)
    if (bm.selectMode & SelectMode.Edge) return [...bm.edges].filter(e => e.hflag & ElemFlag.Select)
    return [...bm.faces].filter(f => f.hflag & ElemFlag.Select)
}
