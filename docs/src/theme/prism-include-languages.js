// The colours of Structured Text in the samples of the documentation. The highlighter of the theme has no grammar for it, and the one it
// could add for `pascal` does not know END_IF, VAR_INPUT or T#250ms. This one names the same kinds of word as the editor of the
// application (packages/zplc-ide/src/utils/monaco-languages.ts); their colours are in docusaurus.config.js.
const words = (list) => new RegExp(`\\b(?:${list})\\b`, 'i');

const structuredText = {
  comment: { pattern: /\(\*[\s\S]*?\*\)|\/\*[\s\S]*?\*\/|\/\/.*/, greedy: true },
  string: { pattern: /'[^'\n]*'|"[^"\n]*"/, greedy: true },
  number: [
    // an address of an input, an output or the memory, a time or a date, a typed or based literal, a plain number
    /%[IQM][XBWDL]?\d+(?:\.\d+)*/i,
    /\b(?:T|TIME|D|DATE|TOD|TIME_OF_DAY|DT|DATE_AND_TIME)#[\w.:-]+/i,
    /\b(?:[A-Z]+#)?(?:\d+#)?\d[\w.]*\b/i,
    words('TRUE|FALSE'),
  ],
  keyword: words(
    'IF|THEN|ELSE|ELSIF|CASE|OF|FOR|TO|BY|DO|WHILE|REPEAT|UNTIL|RETURN|EXIT|CONTINUE|PROGRAM|FUNCTION|FUNCTION_BLOCK|METHOD|INTERFACE|' +
      'EXTENDS|IMPLEMENTS|VAR(?:_[A-Z_]+)?|END_[A-Z_]+|CONSTANT|RETAIN|PERSISTENT|AT|TYPE|STRUCT|ARRAY|CONFIGURATION|RESOURCE|TASK|WITH',
  ),
  'class-name': words(
    'BOOL|BYTE|[DL]?WORD|U?[SDL]?INT|L?REAL|TIME|DATE|TIME_OF_DAY|TOD|DATE_AND_TIME|DT|W?STRING|TON|TOF|TP|CTU|CTD|CTUD|R_TRIG|F_TRIG',
  ),
  operator: [/:=|=>|<>|<=|>=|\*\*|[=<>+\-*/&]/, words('AND|OR|XOR|NOT|MOD')],
  punctuation: /[()[\];:,.]/,
};

export default function prismIncludeLanguages(Prism) {
  for (const name of ['pascal', 'st', 'iecst']) Prism.languages[name] = structuredText;
}
