import {ASSETS} from './assets.js'
import {byGoal, goals} from './goals.js'
import {APP_NAME} from './name.js'
import {$} from './page.js'

// Independent of WebGL on purpose: people can browse before a scene loads.
export function goalPicker({selected, subject, resume} = {}) {
    const initial = !subject
    const dialog = document.createElement('dialog')
    dialog.id = 'goalPicker'
    dialog.setAttribute('aria-labelledby', 'goalTitle')
    dialog.innerHTML =
        '<div class="goalPage"><div class="goalTop"><strong>' +
        document.querySelector('header .mark').outerHTML.replaceAll('blade', 'goalBlade') +
        APP_NAME +
        '<small class="beta">Beta</small></strong>' +
        (initial
            ? (resume ? '<button id="resumeWork"><i data-lucide="history"></i>Continue <span></span></button>' : '') +
              '<button id="ownFile"><i data-lucide="folder-open"></i>Open <span>a 3D </span>model</button><input id="goalFiles" hidden type="file" multiple accept=".glb,.gltf,.bin,.png,.jpeg,.jpg,.webp">'
            : '<button id="exitGoals" aria-label="Close"><i data-lucide="x"></i></button>') +
        '</div><div class="goalIntro"><h1 id="goalTitle">' +
        (initial ? 'What are you creating?' : 'Choose a new look') +
        '</h1>' +
        '<p id="goalNote" aria-live="polite"></p></div><div id="goalGrid">' +
        goals
            .filter(g => initial || !g.film)
            .map(
                g =>
                    '<button data-goal="' +
                    g.id +
                    '"' +
                    (selected === g.id ? ' aria-current="true"' : '') +
                    '><div class="goalArt"><img src="' +
                    ASSETS +
                    'pictures/' +
                    g.image +
                    '" alt="">' +
                    (g.film ? '<small><i data-lucide="clapperboard"></i> Film</small>' : '') +
                    (g.id === 'spin'
                        ? '<video muted playsinline preload="none" loop src="' +
                          ASSETS +
                          'pictures/venetian.webm"></video><small><i data-lucide="play"></i> 0:06</small>'
                        : '') +
                    '</div><div class="goalCaption"><div><strong>' +
                    g.name +
                    '</strong><span>' +
                    g.info +
                    '</span></div><i data-lucide="arrow-up-right"></i></div></button>'
            )
            .join('') +
        '</div><div class="goalFoot">' +
        (initial
            ? '<span>GLB or glTF with its textures</span><button id="skipGoals">Start without a preset <i data-lucide="arrow-right"></i></button>'
            : '<span>Changing the look replaces the lighting and camera. Undo restores your edits.</span>') +
        '</div></div>'
    document.body.append(dialog)
    const note = $('goalNote')
    const intro = 'Pick a sample to get started, or open your own 3D model.'
    note.textContent = initial ? intro : 'Apply a setup to ' + subject + '.'
    window.lucide.createIcons()
    const turn = dialog.querySelector('[data-goal=spin]'),
        movie = turn.querySelector('video')
    const play = () => {
        if (!matchMedia('(prefers-reduced-motion:reduce)').matches) movie.play().catch(() => {})
    }
    movie.onplaying = () => movie.classList.add('playing')
    function stop() {
        movie.classList.remove('playing')
        movie.pause()
    }
    turn.onpointerenter = turn.onfocus = play
    turn.onpointerleave = turn.onblur = stop
    let files
    function accept(list) {
        const fs = Array.from(list),
            main = fs.filter(f => /\.gl(b|tf)$/i.test(f.name))
        if (main.length !== 1) {
            note.textContent = 'Choose one .glb or .gltf file, plus any textures it uses.'
            return
        }
        files = fs
        note.textContent = 'Choose a look for ' + main[0].name + ' '
        const clear = document.createElement('button')
        clear.textContent = 'Use samples'
        clear.onclick = () => {
            files = undefined
            note.textContent = intro
        }
        note.append(clear)
    }
    return new Promise(resolve => {
        function finish(goal) {
            stop()
            dialog.close()
            dialog.remove()
            resolve({goal, files})
        }
        dialog.oncancel = e => {
            e.preventDefault()
            finish()
        }
        if (initial) {
            $('ownFile').onclick = () => $('goalFiles').click()
            $('goalFiles').onchange = e => {
                if (e.target.files.length) accept(e.target.files)
                e.target.value = ''
            }
            dialog.ondragover = e => {
                e.preventDefault()
                e.stopPropagation()
                dialog.classList.add('dragging')
            }
            dialog.ondragleave = () => dialog.classList.remove('dragging')
            dialog.ondrop = e => {
                e.preventDefault()
                e.stopPropagation()
                dialog.classList.remove('dragging')
                accept(e.dataTransfer.files)
            }
            $('skipGoals').onclick = () => finish()
            if (resume) {
                $('resumeWork').querySelector('span').textContent = resume
                $('resumeWork').onclick = () => {
                    stop()
                    dialog.close()
                    dialog.remove()
                    resolve({resume: true})
                }
            }
        } else $('exitGoals').onclick = () => finish()
        $('goalGrid').onclick = e => {
            const card = e.target.closest('[data-goal]')
            if (card) finish(byGoal(card.dataset.goal))
        }
        dialog.showModal()
        dialog.scrollTop = 0
    })
}
