# Object3DComponent and EntityComponentPlugin import each other (a deep import fails)

Found 2026-12-08 (physics audit step 2), already on dev (7ee1698).

`src/plugins/extras/components/Object3DComponent.ts` value-imports `EntityComponentPlugin`, which value-imports
`./components` (its index, with `SampleBodyComponent extends Object3DComponent`). A deep import of `Object3DComponent`
(or of anything that reaches it first, such as `componentTypes.ts`, which imports the whole `viewer` index) loads the
plugin, then the index, while `Object3DComponent` is still undefined:

```
TypeError: Class extends value undefined is not a constructor or null
 ❯ src/plugins/extras/components/SampleBodyComponent.ts:9:42
```

Through threepipe's entry the order happens to work. To fix: what Object3DComponent takes from the plugin (static
`ObjectDispatch`, `GetComponent` and the like) moves to a module both import, or Object3DComponent reaches the plugin
through its `ctx` only; `componentTypes.ts` imports `type` only from `viewer`. A test as
`tests/unit/physics-types-import.test.ts` (its own file) for a deep import of Object3DComponent.
