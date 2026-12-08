# The physics build-cost test is timing based and can fail under the full suite's load

`tests/unit/physics-contract-edges.test.ts` "the build cost is linear in the bodies" measures wall time: a reset of
1000 bodies must take under 8x a reset of 250 and under 1500 ms.

- It caught a real quadratic cost on cannon (eb222f71 woke the sleepers around each removed body by looping every
  body; fixed in df11fd3a by checking once before the next step).
- On 2026-12-08 it failed once on cannon in a full `npm run test:unit` run (at the setPose wake change) and passed in
  the next full run and three times alone, with no code change between: the full suite runs files in parallel, and
  the wall time of the 1000-body reset depends on the machine's load then.

## To do

- Measure something that doesn't depend on load: count the work (e.g. the bodies visited by the plugin's loops per
  reset, through a counter the test reads) and assert that it grows linearly, or run the timing test on its own
  (a separate vitest project without parallel files). Keep the wall-time check only as a coarse bound.
