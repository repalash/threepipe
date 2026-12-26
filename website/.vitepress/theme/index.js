// .vitepress/theme/index.js
import DefaultTheme from 'vitepress/theme'
import './custom.css'
import './docs.css'

import vitepressNprogress from 'vitepress-plugin-nprogress'
import 'vitepress-plugin-nprogress/lib/css/index.css'
import EffectToggle from './components/EffectToggle.vue'
import WebgiShowcase from './components/WebgiShowcase.vue'

export default {
    ...DefaultTheme,
    enhanceApp: (ctx) => {
        DefaultTheme.enhanceApp(ctx)
        vitepressNprogress(ctx)
        // package/webgi-plugins
        ctx.app.component('EffectToggle', EffectToggle)
        ctx.app.component('WebgiShowcase', WebgiShowcase)
    }
}
