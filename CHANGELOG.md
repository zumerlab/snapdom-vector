# Vector changes

## [1.0.6](https://github.com/zumerlab/snapdom-vector/compare/v1.0.5...v1.0.6)

> 15 December 2026

**Fixes**

- **backgrounds:** decode embedded images locally [`8216ea4`](https://github.com/zumerlab/snapdom-vector/commit/8216ea4f50f0baaad5ea712625615c35cd252455)
- **fonts:** reuse embedded capture fonts [`aff2230`](https://github.com/zumerlab/snapdom-vector/commit/aff2230847f2a07be2f27c454f77097ac4eec450)
- **exports:** block stale vector output after SVG edits [`24a5ab6`](https://github.com/zumerlab/snapdom-vector/commit/24a5ab68b8a3647b68e983ed40206f08c1898b62)
- **controls:** preserve placeholder color and opacity [`faa5928`](https://github.com/zumerlab/snapdom-vector/commit/faa59286db1f8a766ca51b96dfd0d6224f93c905)
- **images:** wait for pending inline replacements [`236e3bd`](https://github.com/zumerlab/snapdom-vector/commit/236e3bda6cbe63d2fd14356efca1b62c929d2698)

**Performance**

- **images:** share concurrent bitmap reads [`e1f0d9e`](https://github.com/zumerlab/snapdom-vector/commit/e1f0d9eb5786220cf21054c4cc666cb946504045)

## [1.0.5](https://github.com/zumerlab/snapdom-vector/compare/v1.0.4...v1.0.5)

> 14 December 2026

**Fixes**

- **vector:** a husk of the frosted backdrop copy is not reported as lost content [`239125d`](https://github.com/zumerlab/snapdom-vector/commit/239125d8d562cce645258a8287f0168e989dc6da)

**Docs**

- a README for users, and the repository as it is now [`7d4b336`](https://github.com/zumerlab/snapdom-vector/commit/7d4b3362f2d4bea1e6091b638eea29ab36ab506c)
- the contract links the types file of this package [`8632267`](https://github.com/zumerlab/snapdom-vector/commit/863226795875cd33fda1311090a4a49428a56fcf)

**Tests**

- re-record fx-list against SnapDOM 3.10.1 [`eee7cd3`](https://github.com/zumerlab/snapdom-vector/commit/eee7cd3bc5e660299efb542ad0308de5fd410bde)

**Chores**

- stand alone as its own repository [`3f958a3`](https://github.com/zumerlab/snapdom-vector/commit/3f958a353414690093e6dfb14faed0ad04a2a7bc)

## 1.0.4

> 24 November 2026

**Features**

- **vector:** WOFF2 fonts are rebuilt and embedded by the internal PDF emitter [`280e4b4`](https://github.com/zumerlab/snapdom/commit/280e4b40cbaedb65f7632142bd75dbfda2e19e44)

**Fixes**

- **vector:** the export is framed, laid out and painted as the page is [`3f89f95`](https://github.com/zumerlab/snapdom/commit/3f89f955ccd073d359ce2a7ee77cb80f1ce1912b)

**Refactoring**

- the vector engine writes no PDF; the PDF plugin owns all of it [`acaff7d`](https://github.com/zumerlab/snapdom/commit/acaff7d76e12661a67ae8e1214b71c69f753bcc1)
- one engine per product; the PDF plugin does not use the vector engine [`de4f795`](https://github.com/zumerlab/snapdom/commit/de4f79529174793e2800cd3517b40769d9be59d0)

**Tests**

- **vector:** re-record the fx-grid and fx-img baselines [`037babc`](https://github.com/zumerlab/snapdom/commit/037babc43812bf4d39b7f979bc7ca40a0dded9ff)

**Chores**

- **vector:** the package ships one built file instead of src/ [`39a3040`](https://github.com/zumerlab/snapdom/commit/39a304015495e6dfd91fdbb5df29f4244f21dc98)
- **pdf,vector:** require SnapDOM 3.8.3 [`548afe4`](https://github.com/zumerlab/snapdom/commit/548afe42db29c19ce6c2a1eeddd84f6c86aa1117)

## 1.0.3

> 20 November 2026

**Chores**

- **vector:** require SnapDOM 3.8.1 [`81a140c`](https://github.com/zumerlab/snapdom/commit/81a140c218158a61dd18688ef55bdbbc5bf3337a)

## 1.0.2

> 20 November 2026

**Fixes**

- **vector:** wrapped inline boxes, form text and fieldset frames paint as the page does [`da04465`](https://github.com/zumerlab/snapdom/commit/da0446568b8b2eccb88d2dabe637c4055a799f23)

## 1.0.1

> 17 November 2026

**Fixes**

- **vector:** match lone surrogates without a regex lookbehind [`#567`](https://github.com/zumerlab/snapdom/pull/567)

**Chores**

- release each package from its workspace instead of sixteen root aliases [`37f6b34`](https://github.com/zumerlab/snapdom/commit/37f6b341e842f6480786b663a3bc1123de393659)

## 1.0.0

> 9 November 2026

- First release as its own package, `@zumer/snapdom-vector`. Up to `@zumer/snapdom-plugins` 4.4.1 the same exporter shipped at that package's `/vector` subpath; its earlier history is in [packages/plugins/CHANGELOG.md](https://github.com/zumerlab/snapdom/blob/main/packages/plugins/CHANGELOG.md). Options and behavior are unchanged; only the import changes.
