/** threepipe cloud: sign-in, the drive and the catalog. `VITE_CLOUD=http://localhost:8787` for a local one (npm run dev:cloud). */
export const CLOUD: string = (import.meta.env.VITE_CLOUD || 'https://cloud.threepipe.org').replace(/\/+$/, '')
