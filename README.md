# Who Knows You?

A PS1-style avatar that shows you what your apps know about you. You build a late-90s 3D version of yourself, drop in your data exports from 12 apps, and cards appear around your avatar showing what each company has recorded about you, including the links between apps that no single company shows you.

Everything runs offline on your own computer. Nothing is uploaded.

![Who Knows You?](figures/01-laptop-data.png)

- **Case study (design):** [CASE_STUDY.md](CASE_STUDY.md)
- **Technical write-up:** [CASE_STUDY_technical.md](CASE_STUDY_technical.md)
- **Figures:** [figures/](figures/)
- **App:** [code/](code/)

## Run it

You need [Node.js](https://nodejs.org) (any recent version). There's nothing else to install.

1. Double-click `code/Start Avatar.cmd` (Windows), or run `node serve.mjs` in `code/` and open http://127.0.0.1:5178.
2. Put your export zips in the matching folders in `code/data/`, or try the invented exports in `code/samples/` (see `code/samples/README.txt`).
3. Build your avatar, then press **Tab** to see your data.

Run the tests with `node test.mjs` in `code/`.
