# Fonts in the PDF

Arimo (https://github.com/googlefonts/arimo), under the SIL Open Font License 1.1 (`OFL.txt`). It is as wide as Arial and Helvetica. Used by
`features/project/pdfFonts.js`.

The files hold only the characters a schema can need (Latin, Greek, Cyrillic, arrows, mathematical signs), so they are about 90 kB each instead
of 330 kB. Made from the static fonts of the npm package `@expo-google-fonts/arimo` 0.4.3 with fonttools 4.60.1, for each of the four styles:

```
pyftsubset Arimo_400Regular.ttf --layout-features= --no-hinting --name-IDs='*' --output-file=Arimo-Regular.ttf \
  --unicodes=U+0020-007E,U+00A0-024F,U+02C6-02DD,U+0370-03FF,U+0400-045F,U+0490-0491,U+1E80-1E85,U+1E9E,U+1EF2-1EF3,U+2000-206F,U+2070-209C,U+20A0-20BE,U+2100-215F,U+2190-2195,U+2202-2265,U+25A0-25E6
```
