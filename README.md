# Haath (हाथ)

Translate and learn **Indian Sign Language** with a webcam, right in the browser.

- **Translate**: full-screen camera; recognised signs appear as English + Hindi subtitles and can be spoken aloud.
- **Learn**: camera on one half, a stick figure showing the sign on the other; Haath checks your sign and tells you when it's right.
- **Record**: someone who knows ISL records each sign (3-second takes). Haath learns it instantly and uses the take as the stick-figure animation.
- Night mode, phone layout, and the camera video never leaves the device.

## Run it

```bash
npm install
npm run dev
```

## How it works

1. **MediaPipe Hand Landmarker** finds 21 points on each hand (two hands, since most ISL letters are two-handed). Pose is tracked only on the Record page, for the stick figure.
2. Each frame becomes a 130-number vector: every hand measured from its own wrist and scaled by palm size, plus where the hands are relative to each other (`src/lib/features.ts`).
3. A **k-nearest-neighbours** classifier compares it with the recorded frames (`src/lib/classifier.ts`). No training step, so new signs work straight away. Frames far from every recording are ignored.
4. A sign is added to the subtitles once it's seen for ~10 frames in a row.

Recordings are stored in the browser (IndexedDB). Use **Download pack** on the Record page, and save the file as `public/signs/pack.json` to ship the signs to every visitor.

## Limits

- Haath only knows signs that have been recorded. Recordings must come from someone who signs ISL correctly.
- It reads hand shapes frame by frame. Signs that depend on movement, or on where the hand is relative to the face, may be confused with each other. A sequence model (and a public dataset such as INCLUDE) is the next step.
- The MediaPipe runtime and models load from jsDelivr and Google's model storage on first use.

## Importing a dataset

Open `#/import` (or **Record → Import a dataset**) and choose a folder with one sub-folder per sign (`A`, `B`, `1`, `Thank you`…). Haath reads the hands in each photo with the same MediaPipe model the site uses live, keeps 20% of photos aside, and reports accuracy on them. Photos are mirrored as extra training data so either hand works. Save the result to the browser, or download it as `public/signs/pack.json`.

Keep datasets outside this folder (for example `C:\haath-data`): they are large, and this folder is synced by OneDrive.

## Dataset credits

If you ship a pack built from these datasets, credit them on the site:

- *Indian Sign Language (ISL)* by Prathum Arikeri, Kaggle. CC BY-SA 4.0: packs built from it must be shared under CC BY-SA 4.0 too.
- *INCLUDE: A Large Scale Dataset for Indian Sign Language Recognition*, Sridhar et al., Zenodo record 4010759. CC BY 4.0.

## Moving signs (greetings)

Signs learned from videos (INCLUDE) are recognised as a whole movement, not frame by frame. Each video is read with the same hand and body trackers. The part with raised hands is stretched to 12 moments, and each moment records the handshape and where the wrists are relative to the shoulders (`src/lib/sequence.ts`). Live, Haath watches from when your hands come up until they go down, then matches the whole movement (`src/lib/segments.ts`). In leave-one-out testing on all 190 INCLUDE greeting videos (9 signs: hello, how are you, alright, good morning, good afternoon, good evening, good night, thank you, pleased) it got 153 right, 9 wrong (mostly between the "good ___" signs, which start the same way) and 28 "not sure". The Learn avatar replays a real signer's recorded movement (`src/components/AvatarMotion.tsx`).
