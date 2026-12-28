# Changelog

All notable changes to Plugged are written here, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the versions follow
[Semantic Versioning](https://semver.org/): the last number for fixes, the middle one for new features, the first one for big changes.

The version itself is the `<version>` in `backend/pom.xml`. Note every change under *Unreleased* while you work; when you raise the version,
rename *Unreleased* to that version with the date and start a new, empty *Unreleased* above it.

## [Unreleased]

### Security

- Spring Boot 4.2.1 (was 4.2.0), which brings Tomcat 11.0.30 (was 11.0.27) with the fix for CVE-2026-118028. Plugged does not use the part of Tomcat it is about (the RewriteValve), so existing installations were not exposed to it.

### Added

- The name of a page is printed on its sheets (and in the PDF, SVG and PNG), so with several boards or floors every sheet tells which one it shows. A page that still has the name it got by itself (*Blad 1*, *Plattegrond 1*) prints nothing.
- Situatieschema: an element of the list *Nergens geplaatst* goes where you click on the drawing, and the next one of its circuit follows (*Overslaan* leaves one for later, Esc stops). A second click on the element puts it in the middle of the sheet, as one click did before.
- Situatieschema: *Kring* above the components gives every symbol you place the next number of that circuit. A socket or an appliance of a circuit of the eendraadschema is added to it at once; a switch and its lamps can keep one number and wait for *Eendraadschema maken*. After the last element of a circuit the drawing offers a new point of it, or one more of the same lamp (counted in *Aantal*).
- Situatieschema: a long list *Nergens geplaatst* shows the circuits as headings and has a search field (circuit, name, or sheet of the eendraadschema); what it finds can be placed or hidden in one go.
- An empty project asks how you want to begin: with the floor plan (an example home, a plan of your own, or drawing it), with the board (a differentieel of 300 mA, one of 30 mA and a first circuit), or with a file.
- *Eenvoudige weergave* (on the card of an empty project and in Account → Mijn account): only the two schemas of the inspection. It hides the bedradingsschema while nothing is on it, the components, and settings for special cases (free hierarchy, empty symbols, turning, free specs). Off by default, remembered in the browser; projects do not change.
- *Opslaan* and *PDF* are buttons in the top bar, next to *Kaderinfo* (on a phone they stay in the *Project* menu).
- *Kaderinfo* marks the fields the inspection asks for with a star.
- Eendraadschema: a circuit chooses the differentieel it is behind in its Eigenschappen (*Achter differentieel*: one of the board, a new one of 30 mA, or none), and a board gets a button *Groep van 30 mA toevoegen*. The poles, rating, sensitivity and type of a differentieel are fields of their own.
- *Eendraadschema maken* asks under which board the new circuits come when there are several.
- Eendraadschema: an appliance behind a socket has the setting *Telt samen met het stopcontact*, for a USB charger in the same frame or an appliance that is plugged into it. *Controleer* then counts the two as one of the 8 of a circuit.
- A circuit that has no letter yet goes by its name in *Opbouw*, in *Nergens geplaatst* (which lists its elements under that name) and in *Achter differentieel*, so an existing board can be drawn with the texts of its labels first and get its letters at the end.
- Eendraadschema: *Volgende ?* next to *Opbouw* goes to the next element that still has a question mark in its text or values, on every page. For an existing installation that is drawn before everything is known.
- Eendraadschema: the field *Kabel* of a circuit offers the usual cables; any other text can still be typed.
- Eendraadschema: a board on a page of its own can say which sub board of another page it is (*Gevoed door*, in the Eigenschappen of its aansluiting). *Controleer* then looks past the page: the differentials in front of that board count, and so do its circuits for the 8 behind a differential of 30 mA. Without it every circuit of the second board was said to have no differential at all.
- Unsaved work is kept on the device while you draw, also of a project that was never saved. After a closed tab or a crash it is put back when you open the project again. The browser asks before closing a page with work that cannot be sent on the way out.
- Situatieschema: sockets, lighting, controls and appliances each have a colour. *Kleur* above the plan switches it off for the project: everything black.
- Situatieschema: a bar above the plan shows one kind of symbols only, or makes one circuit stand out while the rest fades: by its name, also before it has a letter, with the sheets it is on. *Met een vraagteken* and *Zonder kring* show what is still to find out. A selected symbol names its circuit in the Eigenschappen, with *Toon deze kring*. Only on the screen.
- Situatieschema: *Afdrukken op* above the plan chooses the paper of the plans: A4 as before, A4 on both sides (sockets and appliances on the front, lighting and controls on the back), or A3 (the plan larger, with more room between the symbols). The eendraadschema stays on A4, the drawing itself does not change.
- A legend on every printed plan, in free room, with the meaning of the colours. The AREI asks one for symbols that are not in its table 2.23, such as a usb charger or a smoke detector; the ones that are on no plan come on a last sheet *Legende*, so a project with such symbols can take a page more.
- Situatieschema: a double, triple, ... socket is the symbol of the AREI for it, one arch per socket on one line, with arches as large as the one of a single socket, so on a plan you see how many there are. The eendraadschema and the bedradingsschema keep the smaller arches.
- A symbol for a quadruple socket (*Viervoudig stopcontact*), next to the double and the triple one: in the palettes, the price list and the .eds export. Any other number is still *Aantal* of a socket.
- The double, triple and quadruple socket are drawn with child protection. Since 01/03/2025 every new socket up to 16 A has it (IPXX-D, AREI 5.3.5.2 a), so *Controleer* now counts them too when a symbol of your own has none.
- *Overzicht*: a project that is under way opens with what comes next: one job for in the house and one for at the desk, how far the testing, the cables and the plan are, and everything that is left until the inspection, grouped by where it is done (look up in the house, change in the board, fill in here, just before the inspection). The same remark about many circuits of a board is one line; each line leads to its place. The wording of the AREI is behind *Waarom?*.
- *Kringen*: every circuit of the house in one list, with what hangs on it, in which rooms, its breaker and cable, and whether it was tested. Search and filters (to test, without a cable, an open question, to put right); one circuit opens with everything about it, and three notes: what is certain, what to look up, what to put right.
- *Kringen* › *Testen*: a test round for a phone. Choose a board, switch one breaker off, and tap on the plan or in the list what has no power any more. What went off without being drawn on that circuit is added there and then: a loose symbol of the plan, a point of another circuit, or something new. Every tap is kept, the round goes on where it was. A circuit counts as tested only when you say so and every point on it was seen, with the date; what is drawn on it afterwards is pointed out.
- *Kringen* › *Kabels*: the cable, its placement and conduit of all circuits in one table, for many circuits at once. The cable that usually goes with a breaker is offered in grey and counts only when you take it over; one that is too thin says so. The sensitivity and type of every differentieel are there too.
- Two people on the same project, or one on two devices: what both changed is put together, also when one of them worked without a connection. Only where both changed the same thing in different ways you choose which one stays.
- Side by side the two schemas follow each other: a circuit chosen in the eendraadschema stands out on the plan, on its floor, and a symbol chosen on the plan is found in the eendraadschema.
- *Naar keuring*: the last stretch in numbered steps: what is still open, a letter for every circuit (a proposal in the order of the boards that you look at first; letters that are there stay), Kaderinfo, the measurements, labels for the boards (CSV), and the PDF, print and QR code.

### Changed

- A first visit starts a short tour of six cards (how to begin, the two schemas, *Controleer*, saving and the PDF). The full tour, which draws along, starts from its first card or from *Info*.
- An empty project shows no warnings on its tabs yet; *Controleer* still lists what is missing.
- *Eendraadschema maken* puts new circuits with sockets, lighting, a washing machine, dryer, dishwasher or car charger behind a differentieel of 30 mA, at most eight behind each and a car charger alone. They hung behind the 300 mA only, so *Controleer* gave an error for each of them right away. A tick per circuit in the dialog changes it.
- Situatieschema and bedradingsschema: the tool rail stands beside the drawing on a wide screen, so it no longer hides the left side of the plan. Folded away it is one button in the corner, as before.
- Eendraadschema: on a wide screen (from 1200 px) the Eigenschappen stand in a column at the right, so they stay in view with categories of the palette open and next to a long *Opbouw*. The toggle above the column puts them back at the left.
- Situatieschema: easier to read. Walls are a light grey band instead of thick black lines, doors, windows, names and furniture are grey, and the symbols have heavier lines (lights, spots and leds are a bit larger). The white around a marking keeps lines behind it from running through it, in the PDF too.
- Situatieschema and bedradingsschema: the grid is only visible while you draw, place or move something, and for a moment after a step with the arrow keys or another *Raster*.
- One bar for the places to work: *Overzicht*, *Kringen*, *Eendraadschema*, *Situatieschema* and *Naar keuring*; on a phone it is at the bottom, within reach of a thumb. *Naast elkaar* is a switch in it, and a cross on each half hides that half. *Kaderinfo*, the bedradingsschema, the components, Info, Account, the language and signing out are in the menu at the right.
- The standard colours are light. *Werkbank* (dark) and *Helder* are still in Account.
- The rooms of a circuit: in an open space with several names (kitchen, dining and living room without a wall between them) a symbol belongs to the nearest name instead of to the largest one.
- The sheets of a schema stand on one line, with their actions in a menu. The Eigenschappen show what matters first; the rest is under *Meer*.
- On a phone a schema opens to look at, as large as the screen: one finger moves it, *Bewerken* brings the tools, and the panels slide in from the bottom. A circuit asked for from *Kringen* is shown in the middle of the plan.
- Side by side the plan keeps the width of its half on a full HD screen; its panels open one at a time.

### Fixed

- Development: `DEV_PORT` and `BACKEND_PORT` (environment or `frontend/.env.local`) work again for `npm run dev`, as the README says.
- *Eendraadschema maken* links the board symbol on the plan to the board of the eendraadschema. It stayed a loose symbol, so *Controleer* and the list *Nergens geplaatst* said the board was not on the situatieschema (also on a plan an AI assistant drew).
- PDF of the schema (also through the QR code): *Δ30mA*, *Ω* and the arrows of *vervolg op blad 2 →* came out as other characters, and letters such as *ğ* or *ł* in a name too. The PDF now has a font of its own (Arimo), in the title block as well, and centred texts stand where they stand on the screen.
- Controleer: a relay or contactor, impulse switch, dimmer or other module in the board, and a transformer, time switch or domotics unit with something behind it, no longer count as an appliance. A switchable socket counted twice towards the 8 sockets per circuit, and an oven behind a relay was said to need a circuit of its own.
- Situatieschema: the symbols used last stand next to each other as small tiles above the components again, instead of each on a line without a name.
- Side by side, in a half narrower than 900 px, the plan you edit keeps a usable size: it was some 170 px wide between its panels. The panels now open one at a time, with two buttons above the plan.
- Controleer: when more than five circuits have no breaker or cable section filled in, that is one message with their names instead of one for every circuit. A circuit without a letter (it feeds a board) goes by its text instead of *Kring (automaat)*.
- Eendraadschema: a new circuit gets the first letter that no page uses. Every page started again at A, so two boards got circuits with the same letter.
- EDS export: a differentieel that groups circuits is written (as a differential circuit with a board for its circuits); it was left out without a word, with the protection of those circuits.
- Controleer: more than eight circuits behind the 30 mA protection of a circuit or of the connection itself are reported too, as behind a separate differentieel.
- Controleer: with an earth resistance above 30 Ω, the points behind the 30 mA protection of a circuit or of the connection are counted too.
- *Eendraadschema maken* finds circuits with any name: LAADPAAL2 is point 2 of LAADPAAL, and K1-2 is point 2 of K1 (it became point 12 of K).
- EDS import: a differential circuit with a board without a name or an earth becomes a differentieel that groups its circuits, as it was drawn, instead of one with a sub board *Verdeelbord*.
- Eendraadschema: a *Differentieel* that groups circuits is drawn on the sheet, with its specs (Δ30mA, 4P - 40A, Type A) and its circuits on a rail of its own. It was only in *Opbouw*, so the printed schema missed a protection the AREI asks for (3.1.2.2 a). Existing projects with such a differentieel look different and may take more sheets. A circuit dropped on the rail joins the group.
- Saving: opening another project while a save was on its way gave that project the number of the saved one, and the next (automatic) save overwrote it.
- Saving: a save that waited for a connection was sent after a newer one, and came back as a copy with the older drawing. Also no copy any more when the server had the work already and only its answer was lost, and one refused save does not hold up the others.
- Saving: two saves at the same time no longer count as a conflict, a new project saved twice in a row is created once, and a save on a hanging connection is given up and kept on the device.
- The same user on two devices (or with an AI assistant): a newer version saved elsewhere is offered, also when there are unsaved changes, and right after a refused save.
- Drawing while a newer version, a project or a plan (PDF, picture) loads, or while *Opslaan als* is on its way, is no longer lost.
- A copied sheet leaves out its background plan when the plans together would be too large to save, and a project that is too large says so.
- PDF: small texts stood a bit too high and beside their place, so a marking could touch its symbol. They now stand where the screen shows them.
- The page a QR code opens prints every sheet from the edge of its paper. The room around the sheets on the screen shifted them, so the print began with an empty page.
- Symbols drawn with arcs (a spot, a bell, a toilet) were taken for larger than they are, so the marking of a spot stood too far away.
- Situatieschema: a marking makes room for one that has fewer free places, so they overlap less on a full plan.
- Situatieschema and bedradingsschema: after dragging a selection box over markings, the next drag moved the selected text instead of the symbols.

## [1.2.0] - 2026-12-11

### Added

- Situatieschema: *Verbinden* in the tool rail connects symbols (a switch and its light points) with a slightly curved dotted line: drag from one to the other, or click both. A symbol without a marking takes over the marking of the other; connected symbols stay bound, so a marking typed on one goes to all of them. *Wis* removes a connection; the lines are printed.
- Situatieschema: existing plans get their connections in one go: with *Verbinden* chosen, *Gelijke nummers verbinden* connects the symbols that have the same number (a switch and its light points), on this sheet or on all sheets, each to the nearest one.
- Situatieschema: a switch *Verbindingen* under the Verbinden tool shows or hides the connections of a sheet; printing and the PDF follow it.
- Side by side (*Toon situatieschema* on the eendraadschema, *Toon eendraadschema* on the situatieschema and bedradingsschema, wide screens): the eendraadschema and the situatieschema (or the bedradingsschema) on one screen, each scrolling on its own, with a divider that starts half and half and can be dragged; the schema of the tab keeps its panels, the one opened next to it shows only its drawing (the other tab swaps them); the keyboard acts in the half last clicked.
- The version of Plugged shows next to its name on the sign-in and register pages and at the bottom of the Info page.
- An exported project file (.json) says which Plugged made it and when (`plugged: {version, exported}`); opening a file of a newer version shows a warning to check that everything came across.
- `docker-build.sh` recreates the running Docker Compose services of `plugged:latest` on the new image after the build (`RESTART=0` to only build).
- Verdeelkast: the connection points of a kamrail sit at its left end and can be dragged along it (or past its ends) with the blue handle of a selected rail, without moving the rail.
- Verdeelkast: a wire attaches anywhere along a bar of a kamrail, straight above or below a terminal (or the previous point of the wire) when one is close by; each bar runs from its first to its last tooth or wire, so no stubs stick out. The connection points of a rail only show when it is selected.
- Verdeelkast: a wire drawn from (or to) a kamrail takes the colour of that conductor (brown, black, grey, blue) and the thickness of the bar.
- Bedradingsschema: where a wire runs through the devices of a distribution board, it is drawn dotted: it runs behind the DIN rail.
- Verdeelkast: a wire from a terminal on top of a device to one at the bottom of a device of the same row (from one differential to the next) is drawn straight, dotted behind the DIN rail, instead of at right angles over the other terminals.
- Verdeelkast: a wire on a terminal L, L1, L2, L3 or N takes the colour of that conductor (brown, black, grey, blue) and the thickness of a kamrail bar, as a wire on a kamrail (so its dots behind the DIN rail show).
- Bedradingsschema: a loose wire end stays in line with the previous point of the wire when that is closer than half a grid step, so a wire drawn straight up from a terminal (not on the grid) stays straight.

### Changed

- Situatieschema and bedradingsschema: *Maten* moved from the top right of the drawing to the tool rail, as a switch under the ruler (*Meten*).

### Fixed

- Verdeelkast: a circuit breaker of phase and neutral (1P+N) takes two modules, one per pole, like every other device.
- Eendraadschema: the arrow keys move the selected element a place earlier (← ↓) or later (→ ↑) among its neighbours, as the buttons in Eigenschappen do; the shortcut list on the Info page names the arrow keys.
- Situatieschema and bedradingsschema: after choosing a grid size the arrow keys moved through the list of sizes instead of moving the selection; the list now gives the focus back to the drawing, and arrows on it move a selection.
- Verdeelkast: the numbers in the Eigenschappen (width of a device, rows and modules of a board, first and last module of a rail) change as they are typed or stepped; before, they waited for Enter, and a click on the drawing closed the panel without changing anything.

## [1.1.0] - 2026-12-07

### Added

- Situatieschema and bedradingsschema: turn a drawing from portrait to landscape (or back) in one go. The *90°* button next to *Maten* turns the whole drawing a quarter clockwise around its middle, with the plan behind it; a selection turns as a whole with *Als geheel draaien* (90° either way) or Shift+R. Walls, doors, windows, symbols, wires, frames and distribution boards turn together; texts and boards stay upright; the drawing is kept on the sheet, and a message says when it is too large for it (a smaller scale makes it fit). Ctrl+A selects everything on the sheet.
- Bedradingsschema: distribution boards (*Verdeelkast (DIN)* at the top of the components). A board asks its rows and modules per row; DIN components (main switch, differential, circuit breaker, RCBO, surge protection, kWh meter, impulse relay, contactor, smart module such as a Shelly, time switch, dimmer, bell transformer, power supply, fuse holder, DIN socket, indicator light, terminal, blanking plate and a free one) go on its rows, are dragged along a row or to another row, and have poles, width, marking and label. Comb busbars (*Kamrail*: L, L+N, 3 phases, 3 phases + N) join the terminals under or over the devices of a row; wires attach to the terminals of the devices and to the feed end of a busbar, and follow the board when it moves.

### Fixed

- Phone and narrow tablet: the lines of the top bar and of the sheet tabs fill the width evenly instead of ending ragged on the left; the buttons for the sheet shown (rename, duplicate, move, delete) share a line of their own, and the language picker shows its whole name.

## [1.0.5] - 2026-12-01

### Added

- Switches: a *Verklikkerlamp* checkbox (in the eendraadschema and on the situatieschema) draws a cross in a larger circle of the switch, like *Waterdicht* draws the h of a socket; the *Schakelaar met verklikkerlamp* is drawn the same way.
- Situatieschema and bedradingsschema: a scale per page (Kaderinfo opened on the page): a site plan at 1:200 next to floor plans at 1:50, the drawing keeping its real sizes.
- Sheets can also be renamed by double-clicking their tab.
- The PDF of a project is named after the address in the Kaderinfo (e.g. `Grensstraat 80, 2950 Kapellen.pdf`), else after the project, instead of `schema.pdf`.
- Situatieschema: Shift + arrow moves a selection a fifth of a raster step; without raster an arrow moves it 1 mm.
- Professional features, switched on under Mijn account › Professioneel (off for a new account): Offerte, Factuur, Prijzen, Klanten and Facturen.
- Klanten: a client register (VAT numbers checked), to pick the client of an offerte or invoice.
- Offerte: the client signs it on the tablet, or at home through a link; the signature is on the PDF and shows when the offerte changes after it.
- Factuur: from the offerte, adjusted after the installation (material, hours), issued with a number of its own (F2026-0001, in order of date) and never changed afterwards; creditnota's; marked paid.
- Peppol: the invoice as a Peppol BIS Billing 3.0 e-invoice (UBL) to send through your Peppol access point, with what it would refuse listed first.
- Offertes and invoices go out by mail through your own mail program (on a tablet: its share sheet with the PDF attached).

### Fixed

- Situatieschema: the arrow keys also move the selection right after ticking a checkbox in Eigenschappen; a door turned the other way on its wall stays turned when it is moved.

## [1.0.4] - 2026-12-01

### Added

- Situatieschema: curved walls: drag the middle of a selected wall or type its bend; rooms, areas and lengths follow the arc, and doors and windows on it bend along.

## [1.0.3] - 2026-11-27

### Added

- Situatieschema: an existing plan (a PDF page or a picture) behind the sheet: fitted to scale with two points, movable, with its visibility, optionally printed; kept small (at most 800 kB per sheet, 3 MB per project). The AI link does not pass the image on to the assistant.
- Situatieschema: the *Meten* tool (segments and total in metres, only on the screen); *Kamer* asks for the room name and puts it in the middle with its floor area.
- Situatieschema: *Meten* and *Plan als achtergrond* are entries of the tool rail with a small panel; the symbol size is in the symbol palette (*Grootte op dit blad*) and free drawing is the last choice of *Raster*, so only the grid choice is left under the plan.
- Offerte: options priced apart and outside the total, numbered versions with the earlier ones listed, and a deposit with the balance on delivery.

### Changed

- Everything up to date: Java 25 (was 21; the Docker images and the desktop program too), Spring Boot 4.2.0, Node 26 LTS for the build, React 19 and the other frontend packages (Vite, Vitest, Playwright, jsdom, pako 3 ...), and the GitHub Actions of the release workflow. The Docker build installs `libatomic1`, which Node 26 needs on Linux.
- The first page loads about 60 % less: the offerte, the exports, the QR code, the info and account pages and the French and English texts load when they are needed (in the background right after the start).
- Situatieschema: the copy button of a selection stands next to the trash button instead of under it.

### Fixed

- Deleting a sheet (or a circuit or element) of the eendraadschema made its symbols disappear from the situatieschema; they now stay as loose symbols with their type and marking (B4), so *Eendraadschema maken* can make them again.

## [1.0.2] - 2026-11-24

### Changed

- Situatieschema: the default symbol size is 150 % (was 200 %).

### Fixed

- Release workflow: the Maven cache is kept when the version changes and downloads are retried, so a build no longer fails on Maven Central's "429 Too Many Requests".

## [1.0.1] - 2026-11-24

Not released as downloads: its build failed on Maven Central's rate limit (see 1.0.2). Its changes are part of 1.0.2.

### Added

- Situatieschema: copy and paste with Ctrl+C / Ctrl+V (also to another sheet), Ctrl+X and Ctrl+D, and a copy button with the trash button of the selection.
- Situatieschema: a *Symbolen* slider under the plan sets how big the symbols are drawn; they do not follow the scale.

### Fixed

- Eendraadschema maken: several of the same lamp in one point (four spots marked B4) became four elements; now one element with its count (*x4*).
- AI link: the steps now point to Customize › Connectors and Customize › Skills (the current place in Claude), with the Owner step for Team/Enterprise.
- The downloadable skill had a description longer than the 200 characters claude.ai accepts, so uploading it failed.

## [1.0.0] - 2026-11-22

The first release.

### Added

#### Drawing
- **Eendraadschema**: multi-sheet A4 single-line diagram with connection, kWh meter, main differential, boards and circuits; palette with
  drag & drop and a preview, properties panel, a collapsible *Opbouw* tree, circuits packed tightly over continuation sheets.
- **Situatieschema**: floor plans with walls, rooms, doors, windows, dimensions and the symbols of the eendraadschema, with the circuit and
  point next to each symbol; starter templates of a house; a tool rail with keyboard shortcuts; *Eendraadschema maken* from a marked plan.
- **Bedradingsschema**: a free wiring diagram with wires, frames, line styles and the IEC 60617 symbols.
- **Componenten**: a library of AREI (table 2.23) and IEC 60617 symbols (about 495), and a symbol editor for own symbols, shareable with
  groups.
- Room names with their floor area on the plan, and room names as the name of a circuit.
- Recently used symbols above the palette.
- Undo and redo (100 steps).

#### Checking and calculating
- **Controleer**: checks against the AREI (Book 1), each message with its article, grouped, with what is still missing before the
  inspection; rules can be switched off per user.
- **Kabelberekening**: cable length (typed or estimated from the plan), voltage drop, short-circuit current at the end of the cable and the
  maximum length per breaker.
- Measurements for the inspection (earth and insulation resistance) in *Kaderinfo*.

#### Documents
- Vector PDF of all sheets and printing; all sheets as SVG or PNG.
- **Materiaallijst**: the bill of materials, with cable lengths, as Excel or CSV.
- **Offerte**: price lists of the user (shareable with a group) with articles, what each symbol is made of, cover frames per number of
  places and direction, labour, margin and VAT; an offerte of a project as PDF and Excel. On the situatieschema symbols can be mounted
  horizontally or vertically and combined in one cover frame.
- QR code of a project to stick on the circuit board.
- Import and export of `.eds` files of the online eendraadschema tool, and of Plugged's own `.json`.

#### Working together
- Accounts with approval by an administrator, groups, projects shared with groups, an educational mode for teachers and students.
- Versions, history and restore of every project; duplicate; trash; search and sort.
- Who else has a shared project open, and a warning when somebody else saved it in the meantime.
- Own data export and removing one's own account (GDPR).

#### Ways to run
- **Server**: one jar (Spring Boot 4.1.2) or Docker, with an H2 database.
- **Offline and installable (PWA)**: installable as an app; opens without a connection once it was used; saves without a connection are
  kept on the device and sent when the connection is back, without overwriting somebody else's work.
- **Desktop program** for one computer (Windows, macOS, Linux): no server and no account, the data stays on the computer; built by
  `desktop/jpackage.sh` and released by the GitHub workflow when the version in `backend/pom.xml` is raised.
- **AI link**: users connect their own AI assistant (Claude, ChatGPT, Claude Code) through MCP with OAuth or a personal key, so it can
  draw floor plans in their projects; a downloadable skill for the assistant.

#### Other
- Dutch, French and English.
- Three colour themes (Marine, Werkbank, Helder); works on laptops, tablets and phones.
- Info page with how to use, FAQ, contact through the mail program and a donate link.

[Unreleased]: https://github.com/Jerry911/plugged/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/Jerry911/plugged/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/Jerry911/plugged/compare/v1.0.5...v1.1.0
[1.0.5]: https://github.com/Jerry911/plugged/compare/v1.0.4...v1.0.5
[1.0.4]: https://github.com/Jerry911/plugged/compare/v1.0.3...v1.0.4
[1.0.3]: https://github.com/Jerry911/plugged/compare/v1.0.2...v1.0.3
[1.0.2]: https://github.com/Jerry911/plugged/compare/v1.0.0...v1.0.2
[1.0.1]: https://github.com/Jerry911/plugged/compare/v1.0.0...e96957d
[1.0.0]: https://github.com/Jerry911/plugged/releases/tag/v1.0.0
