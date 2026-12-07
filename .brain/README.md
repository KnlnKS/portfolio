# .brain

What the code knows but cannot say in a name.

Source files carry no comments. A reason that fits in a name goes in the name; one that a test can pin down goes in the test; one that explains a change goes in the commit message. What is left is knowledge about things outside this repository, mostly how other people's sites and APIs behave, and the few decisions whose reason is a measurement. That lives here, one file per area, under a heading for the module it is about.

When something surprises you, write it down here before you move on.

- [investors.md](investors.md): how each firm's site lists its portfolio
- [job-boards.md](job-boards.md): how each applicant tracking system answers
- [sync.md](sync.md): merging companies, settling claims, corrections made by hand
- [snapshot.md](snapshot.md): the file format the sync writes and the site reads
- [web.md](web.md): rendering, the browser, and deployment
- [tooling.md](tooling.md): why the lint rules are what they are
