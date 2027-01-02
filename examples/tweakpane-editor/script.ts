import {_testFinish, _testStart} from 'threepipe'
import {startThreeEditor} from './ThreeEditor'

// The editor and its setup from the page's query (?m=, ?layout=, ?env=, ...): see startThreeEditor in ThreeEditor.ts
async function init() {
    await startThreeEditor({canvas: document.getElementById('mcanvas') as HTMLCanvasElement})
}

_testStart()
init().finally(_testFinish)
