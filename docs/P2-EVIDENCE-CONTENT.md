# P2 evidence classification
Source: workflow 49440333373 attempt 2, artifact 16835261772, approved APK revision 2286afd5da85499dc22bc5c564b90026d31d4364. Original bytes and APK remain unchanged.
Visual inspection of both themes:
- demo-reviewed: reviewed script.
- demo-storyboard: also reviewed script (not storyboard).
- demo-studio: storyboard diagrams (not Studio).
- demo-sample-ready: light shows ready monitor; dark shows Projects scene detail (not ready monitor).
- demo-projects: library.
Missing: correctly presented Studio in both themes and dark ready monitor. Do not relabel those missing captures as PASS.
New test branch checks destination anchors before and after a real compositor settling interval. This is a regression guard, not pixel-level semantic proof; visual review of uploaded PNGs remains required. No changes to app code, approved APK, signing or publication.
