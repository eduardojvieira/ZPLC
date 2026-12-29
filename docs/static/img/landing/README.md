# Pictures of the landing page

`plant-belt-to-sensor-en.png` and `plant-belt-to-sensor-es.png` are byte-for-byte copies of the machine images of the first
plant lesson, `packages/zplc-ide/lessons/plant-belt-to-sensor/images/machine.en.png` and `machine.es.png`: as committed in b0e8a6116
(`docs(learn): show the first plant scenes and the tanks as the 3D view opens them now`). They were drawn by the command below, and then
brought to one size and to 256 colours:

```
cd packages/zplc-ide && bun scripts/learn/machine-images.ts --scenes belt-to-sensor
```

Evidence level, as the script says: the plant renderer and the plant core in a page of the development build, software GL
(SwiftShader, headless); not the packaged application, not a GPU. The picture is a still of the first view of the scene.

The first screen of the landing page shows this still only while the recorded run is not here: the video, the pictures and the `run.json` of `run/`,
written by `bun run docs:screenshots -- --landing` (`docs/src/components/LandingPage/Hero.js`, `recordedRun.js`).
