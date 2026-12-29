import {CloudAuth} from '@threepipe/plugin-cloud/auth/CloudAuth'
import {CLOUD} from '../endpoint'
import {type Draft, listDrafts} from './draft'

/** Sign in with threepipe (GitHub or Google, on threepipe cloud). Read before the page draws: the key comes in its URL. */
export const auth = new CloudAuth(() => CLOUD)

/** What to open: the project the person was on when they left to sign in, or the last one, when the link asks for nothing else. */
export async function arrive(params: URLSearchParams): Promise<{draft: Draft | null, returned: boolean}> {
    const returned = auth.handleRedirect() !== null
    const asks = ['goal', 'model', 'rig', 'surface', 'view', 'compare', 'start', 'preset'].some(k => params.has(k))
    const draft = returned || !asks ? (await listDrafts()).find(d => returned || !d.pristine) ?? null : null
    return {draft, returned}
}
