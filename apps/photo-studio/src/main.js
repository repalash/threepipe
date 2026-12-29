import {createIcons, icons} from 'lucide'
import './studio.css'
import './mobile.css'
import './workspace.css'
import './motion/director.css'

// the pages draw <i data-lucide="name"> and ask for the icons after each change
window.lucide = {createIcons: () => createIcons({icons})}

const params = new URLSearchParams(location.search)
const {arrive} = await import('./cloud/session')
const {draft, returned} = await arrive(params)
if (params.get('quick') === '1') {
    await Promise.all([import('./quick.css'), import('./goals.css')])
    // the first page: what to make, before a scene loads. Not when the link says it already
    if (returned) window.studioResume = draft
    else if (
        params.get('start') === '1' ||
        ![...params.keys()].some(key => ['goal', 'model', 'rig', 'surface', 'view', 'preset'].includes(key))
    ) {
        const {gallery} = await import('./goals.js')
        const last = draft ?? (await (await import('./cloud/draft')).listDrafts()).find(d => !d.pristine)
        const choice = await gallery({resume: last?.project.name})
        if (choice.resume) window.studioResume = last
        else window.studioChoice = choice
    }
} else window.studioResume = draft
await import('./app.js')
