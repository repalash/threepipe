import {createIcons, icons} from 'lucide'
import {setScreen, wasFullStudio} from './page.js'
import './studio.css'
import './mobile.css'
import './workspace.css'
import './sources.css'
import './motion/director.css'

// the pages draw <i data-lucide="name"> and ask for the icons after each change
window.lucide = {createIcons: () => createIcons({icons})}

const params = new URLSearchParams(location.search)
const {arrive} = await import('./cloud/session')
const {draft, returned} = await arrive(params)
let resume = draft,
    choice
if (params.get('quick') === '1') {
    await Promise.all([import('./quick.css'), import('./goals.css')])
    // the first page: what to make, before a scene loads. Not when the link says it already, or a reload has a project to go on with
    if (
        !returned &&
        (params.get('start') === '1' ||
            (!draft && ![...params.keys()].some(key => ['goal', 'model', 'rig', 'surface', 'view', 'preset', 'trace'].includes(key))))
    ) {
        const {goalPicker} = await import('./goal-picker.js')
        const last = draft ?? (await (await import('./cloud/draft')).listDrafts()).find(d => !d.pristine)
        choice = await goalPicker({resume: last?.project.name})
        resume = choice.resume ? last : null
        if (resume && wasFullStudio()) {
            setScreen(false)
            document.documentElement.classList.remove('openingQuick')
        }
    }
}
const {startStudio} = await import('./app.js')
await startStudio({resume, choice})
