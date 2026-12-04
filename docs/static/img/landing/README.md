# Pictures of the landing page

`plant-belt-to-sensor-en.png` and `plant-belt-to-sensor-es.png` are byte-for-byte copies of the machine images of the first
plant lesson, `packages/zplc-ide/lessons/plant-belt-to-sensor/images/machine.en.png` and `machine.es.png`: the English one as committed in
946133503 (`feat(learn): present the machine in the first plant lesson`), the Spanish one as padded in eba66b204. They were drawn by:

```
cd packages/zplc-ide && bun scripts/learn/machine-images.ts --scenes belt-to-sensor
```

Evidence level, as the script says: the plant renderer and the plant core in a page of the development build, software GL
(SwiftShader, headless); not the packaged application, not a GPU. The picture is a still of the first view of the scene.

The landing page shows the still while the capture of the plant in motion is pending (PUB-003): `plantMotion` is `null` in
`docs/src/components/LandingPage/content.js`, where a comment names each expected file of the capture in motion.
