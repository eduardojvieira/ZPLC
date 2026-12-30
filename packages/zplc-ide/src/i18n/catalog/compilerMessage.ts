/**
 * Messages of the compiler that the application shows in Spanish. The English text is the exact text of the compiler, with
 * its values as markers: src/langsvc/compilerMessageText.ts recognises a message by it, so the two change together
 * (compilerMessageText.test.ts). The first text that fits is taken, so one that begins like a longer one comes after it.
 * An ellipsis stands for words that the Spanish leaves out. Keys `compiler.*`; those of `compiler.at.*` say where, before a
 * message. A message with no text here is shown over the Spanish sentence of its code (`ERROR_CODE_TABLE`).
 */
export const compilerMessageEn = {
  'compiler.dateArithmetic':
    'Type mismatch: the operator {operator} does not take a DATE. For the days between two dates write (UDINT_TO_DINT(d) - ' +
    'UDINT_TO_DINT(e)) / 86400 (up to 68 years apart); for the next day: SEL(TRUE, d, UDINT_TO_DINT(d) + 86400). ' +
    'In LD or FBD, place a block written ' +
    'in Structured Text that does it. For a date with its time use DATE_AND_TIME (DT): the difference of two is a TIME, right up ' +
    'to 49 days',
  'compiler.dateMixedOperator':
    'Type mismatch: the operator {operator} cannot mix a DATE with a {type}: a DATE counts seconds and a {type} counts ' +
    'milliseconds. Give it DATE values only, or, for a date with its time, DATE_AND_TIME (DT) values only: the difference of two ' +
    'is a TIME, right up to 49 days',
  'compiler.dateMixedFunction':
    'Type mismatch: {name} cannot mix a DATE with a {type}: a DATE counts seconds and a {type} counts milliseconds. Give it DATE ' +
    'values only, or, for a date with its time, DATE_AND_TIME (DT) values only: the difference of two is a TIME, right up to 49 days',
  'compiler.noConversion':
    'Type mismatch: a value of type {from} cannot be used where {to} is expected. IEC 61131-3 converts implicitly only to a wider ' +
    'type of the same kind; no function converts {from} to {to}: declare both with the same type',
  'compiler.shiftReal':
    '{name} does not take a value of type {type} as IN: it moves the bits of an integer or a bit string. To multiply or divide by ' +
    'a power of two use * or /, or convert it first, for example with {type}_TO_DINT',
  'compiler.shiftBool':
    '{name} does not take a value of type {type} as IN: it moves the bits of an integer or a bit string. Give it an integer or a ' +
    'bit string, or convert it first, for example with {type}_TO_WORD',
  'compiler.shiftText':
    '{name} does not take a value of type {type} as IN: it moves the bits of an integer or a bit string. Give it an integer or a ' +
    'bit string',
  'compiler.shiftCountConvert':
    'the count N of {name} must be an integer and this is a value of type {type}: give an integer, or convert it first, for ' +
    'example with {type}_TO_INT',
  'compiler.shiftCount': 'the count N of {name} must be an integer and this is a value of type {type}: give an integer',
  'compiler.functionOutput':
    "The {section} '{variable}' of FUNCTION {owner} is never connected to the caller: no call of a function can bind or read it " +
    'yet. Return the value as the result of the function, or use a FUNCTION_BLOCK',
  'compiler.expectedElsif':
    "Expected END_IF for the IF of line {line}, got '{found}'. ELSE IF opens a second IF with its own END_IF: write ELSIF to continue the first one",
  'compiler.splitWord': "Write {word} as one word, not '{found}'",
  'compiler.expectedCloser': "Expected {wanted} for the {word} of line {line}, got '{found}'",
  'compiler.expectedAssign': "Expected := after assignment target, got '{found}'",
  'compiler.expectedValue': "Expected expression, got '{found}'",
  'compiler.expectedStatement': "Expected statement, got '{found}'",
  'compiler.expectedType': "Expected type name, got '{found}'",
  'compiler.expectedUnit': "Expected VAR_GLOBAL, FUNCTION, FUNCTION_BLOCK, PROGRAM, TYPE or INTERFACE, got '{found}'",
  'compiler.il.operand': "Expected operand, got '{found}'",
  'compiler.il.operator': "Expected an IL operator, got '{found}'",
  'compiler.oneExpression':
    "Unexpected '{found}' after the condition: it is one expression, so join its parts with an operator, such as AND or OR",
  'compiler.expectedMember': "Expected member name after …, got '{found}'",
  'compiler.expectedAddress': "Expected I/O address after AT, got '{found}'",
  'compiler.expectedBase': "Expected base FB name after EXTENDS, got '{found}'",
  'compiler.expectedBounds': "Expected .. between array bounds, got '{found}'",
  'compiler.expectedCounter': "Expected loop counter variable, got '{found}'",
  'compiler.expectedMethod': "Expected METHOD in interface, got '{found}'",
  'compiler.expectedTagEnd': "Expected } to close tag, got '{found}'",
  'compiler.expectedAfter': "Expected {wanted} after …, got '{found}'",
  'compiler.expectedName': "Expected … name, got '{found}'",
  'compiler.expected': "Expected {wanted}, got '{found}'",
  'compiler.unexpectedCharacter': "Unexpected character: '{character}'",
  'compiler.openComment': 'Unterminated comment: the comment opened by {open} is never closed with {close}',
  'compiler.openText': 'Unterminated string literal (newline in string)',
  'compiler.il.openText': 'Unterminated string literal',
  'compiler.openWideText': 'Unterminated wstring literal (newline in string)',
  'compiler.openWideTextAtEnd': 'Unterminated wstring literal',
  'compiler.timeEmpty': 'Invalid time literal: write a number and a unit after #, as in T#500ms',
  'compiler.timeUnit': 'Invalid time literal: {value} (it has no unit: write {ms} or {s})',
  'compiler.timeOrder': 'Invalid time literal: {value} (each unit at most once, in descending order from days to nanoseconds)',
  'compiler.timeFraction': 'Invalid time literal: {value} (only the last component may have a fraction)',
  'compiler.invalidTime': 'Invalid time literal: {value}',
  'compiler.timeWhole': 'Time literal {value} is not a whole number of milliseconds: TIME has a resolution of 1 ms',
  'compiler.timeNegative': 'Time literal {value} is negative: TIME is an unsigned millisecond count, 0 to … ms',
  'compiler.timeRange': 'Time literal {value} is out of range: TIME holds 0 to … ms',
  'compiler.unknownIdentifierNear':
    "Unknown identifier '{name}'. Declare it in a VAR block, or in a diagram in its declarations. Nearest valid names:",
  'compiler.unknownIdentifier': "Unknown identifier '{name}'. Declare it in a VAR block, or in a diagram in its declarations",
  'compiler.unknownType': "Unknown type '{type}' in the declaration of '{name}'",
  'compiler.noFunctionNear': "There is no function '{name}'. Nearest valid names:",
  'compiler.noFunction': "There is no function '{name}'",
  'compiler.noCallNear': "There is no function or function block instance '{name}'. Nearest valid names:",
  'compiler.noCall': "There is no function or function block instance '{name}'",
  'compiler.unknownMember': "Unknown member '{member}' on … '{owner}'. Its members:",
  'compiler.callOfBlock':
    "'{name}' is a function block, not a function: declare an instance of it, for example '{example}' in VAR, and call",
  'compiler.declaredTwice': "Symbol '{name}' already defined",
  'compiler.unusedVariable': "The variable '{name}' of {kind} {owner} is declared and never used",
  'compiler.missingParameter': "Function '{name}' is called without its parameter '{parameter}'",
  'compiler.noParameter': "Function '{name}' has no input parameter '{parameter}'",
  'compiler.notParameterOf': "'{parameter}' is not a parameter of {type} (instance '{instance}')",
  'compiler.noProgram': 'No program found in source',
  'compiler.assignConstant': "Cannot assign to constant '{name}'",
  'compiler.convert':
    'Type mismatch: a value of type {from} cannot be used where {to} is expected. IEC 61131-3 converts implicitly only to a wider type of the same kind; convert it explicitly, for example with {conversion}',
  'compiler.convertText':
    'Type mismatch: a value of type {from} cannot be used where {to} is expected. A STRING or WSTRING is text, and IEC 61131-3 converts a text to a number, a BOOL or a time, and back, only through a function',
  'compiler.textLiteral': "Cannot assign a {kind} literal to '{name}' of type {type}",
  'compiler.notText': "Cannot assign … to '{name}' of type {type}: it is not a string",
  'compiler.textMix': "Cannot assign … to '{name}' of type {type}: STRING and WSTRING do not mix",
  'compiler.initialValue': "'{name}' of type {type} cannot be initialised with",
  'compiler.wideCompare': 'A WSTRING cannot be compared yet',
  'compiler.condition': 'Type mismatch: a condition is a BOOL and this is a {type}; compare it, for example',
  'compiler.operatorNumbers': 'Type mismatch: the operator {operator} takes numbers and this is a BOOL',
  'compiler.operatorBits': 'Type mismatch: the operator {operator} takes BOOL or bit strings and this is a {type}',
  'compiler.compareBool': 'Type mismatch: a BOOL cannot be compared with a {type}',
  'compiler.constantRange': 'The constant {constant} does not fit {type} ({low} to {high})',
  'compiler.contactEmpty': "Contact '{id}' '' must reference a declared BOOL variable",
  'compiler.contact': "Contact '{id}' '{variable}' must reference a declared BOOL variable",
  'compiler.contactOutput': "Contact '{id}' '{variable}' must reference a BOOL FB output",
  'compiler.coilEmpty': "Coil '{id}' '' must reference a declared variable",
  'compiler.coilUndeclared': "Coil '{id}' '{variable}' must reference a declared variable",
  'compiler.coilType': "Coil '{id}' '{variable}' must reference a declared BOOL variable",
  'compiler.coilInput': "Coil '{id}' '{variable}' must not write a VAR_INPUT",
  'compiler.blockInstance': "Function block '{id}' instance '{instance}' must be declared as {type}",
  'compiler.blockPower': "Function block '{id}' input '{port}' cannot take the power of the rung: only a BOOL input can",
  'compiler.blockTime': "Function block '{id}' input '{port}' must be TIME",
  'compiler.blockInput': "Function block '{id}' input '{port}' must be a {type} literal or matching symbol",
  'compiler.boxOutput': "Function '{id}' ({name}) needs an output variable",
  'compiler.operandEmpty': "Function '{id}' ({name}) operand {pin} is empty",
  'compiler.operandUnknown': "Function '{id}' ({name}) operand {pin} '{operand}' is neither a declared variable nor a literal",
  'compiler.coilAndBox': "Multiple writers target '{name}': a coil ({coil}) and a function box ({box})",
  'compiler.writtenTwice':
    "Multiple writers target '{name}': use one coil for it, with its conditions in parallel branches, or a set coil and a reset coil " +
    'in two rungs',
  'compiler.branchEmpty': 'Rung {rung}, row {row}: this path of the branch has no element. Put one on it, or remove the branch',
  'compiler.branchWire': 'Rung {rung}, row {row}, column {column}: the path of the branch has no wire here',
  // what is wrong with a declaration, after the place that names the variable
  'compiler.variableType': "type '{type}' is not supported by LD",
  'compiler.variableArea': 'address must use {area}',
  'compiler.variableAddress': 'has invalid address: Invalid I/O address: {address}',
  'compiler.address': 'Invalid I/O address: {address}',
  'compiler.bitAddress': 'Bit-addressed locations require BOOL values',
  'compiler.workAddress': 'automatic WORK symbol collides with located %M symbol',
  'compiler.blockAddress': "Local FB '{name}' address is not supported",
  'compiler.blockInitial': "Local FB '{name}' initialValue is not supported",
  'compiler.initialNone': 'initialValue is not supported',
  'compiler.initialLiteral': 'initialValue must be a {type} literal',
  'compiler.initialNotLiteral': "initialValue '{value}' must be a {type} literal",
  'compiler.initialRange': "initialValue '{value}' is out of range for {type} ({low} to {high})",
  'compiler.initialInteger': 'initialValue is not representable as {type}',
  'compiler.initialReal': 'initialValue must be finite {type}',
  'compiler.initialType': 'initialValue must be {type}',
  'compiler.initialUnsupported': 'initialValue is unsupported for {type}',
  'compiler.initialNotTime': "its initial value '{value}' starts as a TIME literal and is not one",
  'compiler.sfcComment': 'Variable {name} comment may not contain ST block-comment delimiters',
  'compiler.fbdComment': 'the comment must not contain ST comment delimiters',
  'compiler.variableComment': 'comment must not contain ST comment delimiters',
  'compiler.ldName': "{section} variable name '{name}' is not a safe identifier",
  'compiler.ldTypeName': "{section} variable type '{type}' is not a safe identifier",
  'compiler.fbdName': 'the name is not an identifier',
  'compiler.fbdTypeName': "the type '{type}' is not a type name",
  'compiler.fbdLocalAddress': 'a local variable takes no address',
  'compiler.sfcName': 'Variable {section} name must be an IEC identifier',
  'compiler.sfcKeyword': 'Variable {section} name may not be an IEC keyword',
  'compiler.sfcTypeName': 'Variable {name} type must be an IEC identifier',
  'compiler.outsideBranch': 'Rung {rung}, row {row}, column {column}: no wire reaches this element. Move it onto a wire, or delete it',
  'compiler.branchDead':
    'Rung {rung}, row {row}, column {column}: a branch starts here, where no wire brings power. Remove the branch, or start it on a ' +
    'path that has power',
  'compiler.rungWire': 'Rung {rung}, row 1, column {column}: the first row has no wire here',
  'compiler.looseWire': 'Rung {rung}, row {row}, column {column}: this cell is on no branch, so it must have no wire and no element',
  'compiler.declaredAgain': "The variable '{name}' is declared twice",
  'compiler.declaredCase': "Duplicate variable '{name}' differs only by case",
  'compiler.sfcDeclaredAgain': "Duplicate variable name '{name}'",
  'compiler.sfcNoInitial': 'The chart has no initial step: add one from the toolbox',
  // the warnings of a build; a narrowing is an error in a project that asks for it
  'compiler.hexLiteral': 'The hexadecimal literal 0x{digits} is not IEC 61131-3 syntax: write 16#{digits}',
  'compiler.realLiteral':
    'The real literal {literal} is not IEC 61131-3 syntax (a fraction is required before the exponent): write {right}',
  'compiler.narrowingRealStrict':
    'Implicit narrowing from LREAL to REAL: the value is rounded to single precision (about 7 significant digits) and a magnitude ' +
    'above 3.4e38 becomes an infinity; use LREAL_TO_REAL if that is intended. This is an error because compiler.strictTypes is on',
  'compiler.narrowingReal':
    'Implicit narrowing from LREAL to REAL: the value is rounded to single precision (about 7 significant digits) and a magnitude ' +
    'above 3.4e38 becomes an infinity; use LREAL_TO_REAL if that is intended',
  'compiler.narrowingStrict':
    'Implicit narrowing from {from} to {to}: a value that does not fit keeps only its low {bits} bits; use an explicit conversion if ' +
    'that is intended. This is an error because compiler.strictTypes is on',
  'compiler.narrowing':
    'Implicit narrowing from {from} to {to}: a value that does not fit keeps only its low {bits} bits; use an explicit conversion if ' +
    'that is intended',
  'compiler.unreachable':
    'This statement can never run: the statement before it leaves the list (RETURN, EXIT or CONTINUE, or an IF or CASE that always ' +
    'leaves)',
  'compiler.writeOnly': "The variable '{name}' of {kind} {owner} is written and never read",
  'compiler.watchdogReset':
    'WATCHDOG_RESET() does nothing: the runtime feeds the hardware watchdog itself after each completed scan, so a program neither ' +
    'needs nor can feed it; remove the call (it is not a safety control)',
  'compiler.optimizationIgnored':
    "compiler.optimization '{level}' changes nothing: the compiler has one code generator and builds the same code at every level; " +
    "use 'none'",
  'compiler.notListed': "'{file}' is not compiled: it is neither in src nor in a folder listed in libraries of zplc.json",
  'compiler.programNotRun':
    "The program '{name}' is not compiled, so its code was not checked: no task runs it; name it in the programs of a task in zplc.json",
  'compiler.blockNotUsed':
    "The function block '{name}' is not compiled, so its code was not checked: no program uses it; use it in a program that a task runs",
  'compiler.globalListNotRead':
    "'{file}' is not read by the build, so the programs cannot use the variables it declares. To use them, move its text to a " +
    "new Structured Text file of src, such as '{target}'",
  // the warnings of a diagram that builds (WE-13); what a block without a value does goes after the place that names it
  'compiler.rungEmpty': "Rung '{rung}' is empty: it does nothing",
  'compiler.rungLost': "Rung '{rung}' writes nothing: it has no coil, so its result is lost",
  'compiler.contactBare': "Contact '{id}' has no effect: a wire with no element runs in parallel with it",
  'compiler.contactAfter': "Contact '{id}' is after the coil: it does not act on it. Put the conditions before the coil",
  'compiler.secondInitial': "Step '{id}' is a second initial step: the chart starts with both active",
  'compiler.stepUnreached': "Step '{id}' is never active: no transition leads to it",
  'compiler.writtenByTwo':
    "FBD block '{id}' ({type}) writes '{name}', which another block writes too: only the last one that runs counts. Write it in one " +
    'place',
  'compiler.noPriority':
    "Transition '{id}' leaves the same step as transition '{other}', and no priority says which is tried first: the order in the file " +
    'decides. Give each its own priority',
  'compiler.wireNotReadPins':
    "FBD block '{id}' ({type}): it does not read the input '{pin}', so the wire to it does nothing. Remove the wire, or take it to {pins}",
  'compiler.wireNotReadChain':
    "FBD block '{id}' ({type}): it does not read the input '{pin}', so the wire to it does nothing. Remove the wire, or chain another " +
    '{type} block: each one reads two',
  'compiler.wireNotReadNot':
    "FBD block '{id}' ({type}): it does not read the input '{pin}', so the wire to it does nothing. A NOT has one input: delete the " +
    'block and put a new NOT in its place',
  'compiler.sfcTimePrefix': "Step '{id}' {qualifier} action qualifier has an invalid time: {time} is written {right}",
  'compiler.sfcAlias': "Step alias '{alias}' makes .T references ambiguous",
  'compiler.branchInvalidId': "Rung '{rung}' has an invalid branch '{branch}'",
  'compiler.branchInvalid': "Rung '{rung}' has an invalid branch",
  'compiler.wireNotRead': "FBD block '{id}' ({type}): it does not read the input '{pin}', so the wire to it does nothing. Remove the wire",
  // why a wire is refused while it is drawn (LNG-013), and what the build says of the type of a pin
  'compiler.wireEndGone': 'one end of the wire is not on the diagram',
  'compiler.wireOutputs': 'two outputs cannot be wired together: a wire joins an output to an input',
  'compiler.wireEnds': 'a wire joins an output to an input',
  'compiler.wireTaken': "input '{pin}' already has a wire: an input has one source",
  'compiler.selectsNoString': '{name} does not select STRING values; use an IF in Structured Text to choose between strings',
  'compiler.pinNumber': "input '{pin}' is {type}; {block} takes a number (an integer or a real type)",
  'compiler.pinInteger': "input '{pin}' is {type}; {block} takes an integer",
  'compiler.pinBits': "input '{pin}' is {type}; {block} takes a bit string (BYTE, WORD, DWORD or LWORD)",
  'compiler.constantInto': 'an integer constant cannot go into {to}',
  'compiler.constantOwnType':
    'an integer constant is a number and {to} takes only its own type: write a {to} value, or convert it explicitly',
  'compiler.realToInteger':
    '{from} is …, and IEC 61131-3 does not convert a REAL to an integer implicitly; convert it explicitly, for example with {conversion}',
  'compiler.pinConvert':
    '{from} is … and {to} …: IEC 61131-3 converts implicitly only to a wider type of the same kind; convert it explicitly, for ' +
    'example with {conversion}',
  'compiler.pinConvertAny':
    '{from} is … and {to} …: IEC 61131-3 converts implicitly only to a wider type of the same kind; convert it explicitly',
  'compiler.effectNoStart': 'the timer never starts',
  'compiler.effectNoTime': 'the time is zero, so the timer does not wait',
  'compiler.effectNoCount': 'the counter never counts',
  'compiler.effectLimit': 'the limit is zero, so {output} is TRUE from the start',
  'compiler.effectNoLoad': 'the counter has nothing to load',
  'compiler.effectNoEdge': 'the block never sees an edge',
  'compiler.fbdUnknown': "FBD block '{id}' ({type}): this block type is not supported by the FBD transpiler",
  'compiler.fbdUnwired': "FBD block '{id}' ({type}): input '{port}' is not wired",
  'compiler.fbdNoVariable': "FBD block '{id}' ({type}): it has no variable name",
  'compiler.fbdNoInstance': "FBD block '{id}' ({type}): it has no instance name",
  'compiler.fbdNoInputs': "FBD block '{id}' ({type}): it has no inputs",
  'compiler.fbdMixed': "FBD block '{id}' ({type}): its inputs mix BOOL with {other}",
  'compiler.sfcNoCondition': "Transition '{id}' condition must be non-empty",
  'compiler.sfcUnknownStep': "Transition '{id}' references an unknown step '{step}'",
  'compiler.sfcNoAction': "Step '{id}' action '{action}' does not resolve",
  'compiler.sfcActionTime': "Step '{id}' {qualifier} action qualifier needs a time, such as T#2s",
  'compiler.sfcEmptyAction': "Action '{id}' body must be a non-empty string",
  'compiler.sfcStepTwice': "Two steps are called '{name}': give each step a name of its own",
  // what the test engine finds in a test file (TST-009)
  'compiler.il.undeclared': "'{name}' is not declared; declare it in a VAR block of this program",
  'compiler.il.memberType': "the type of '{value}' cannot be determined ({type} has no member '{member}' that the accumulator can hold)",
  'compiler.il.mnemonic': "Unknown mnemonic '{name}'",
  'compiler.il.noLoad': '{operator} reads the accumulator before any LD has loaded it',
  'compiler.il.label': "{operator} jumps to unknown label '{label}'",
  'compiler.il.labelTwice': "label '{label}' is already defined at line {first}",
  'compiler.il.boolNeeded': '{operator} needs a BOOL accumulator, it holds {type}',
  'compiler.il.store': "{operator} stores a {from} accumulator in '{name}' of type {to}",
  'compiler.il.combine': "{operator} cannot combine a {from} accumulator with '{name}' of type {to}",
  'compiler.il.input': "'{input}' is not an input of {type} '{name}'",
  'compiler.il.closed': '{operator}( is never closed',
  'compiler.il.opened': "')' has no matching opening parenthesis",
  'compiler.il.variable': "{operator} needs a variable, '{value}' is a literal",
  'compiler.il.boolVariable': "{operator} needs a BOOL variable, '{name}' is {type}",
  'compiler.test.signalNoTask': 'unknown signal {signal}: no program {program} runs in a task (names are case-sensitive)',
  'compiler.test.signal': 'unknown signal {signal}',
  'compiler.test.align': '{place} must align to tickMs',
  'compiler.test.integer': '{place} must be a non-negative integer',
  'compiler.test.boolean': '{place} must be boolean',
  'compiler.test.bool': '{signal} must be a BOOL {region} signal',
  'compiler.test.keys': '{place} has invalid keys',
  'compiler.test.signalName': '{place} must be a POU.variable signal, or the name of a global',
  'compiler.test.duration': 'durationMs must be positive and align to tickMs',
  'compiler.test.window': '{place} window exceeds durationMs',
  // what a person writes in a step, an action or a transition
  'compiler.sfcActionUnnamed': "Step '{id}' action reference must be non-empty",
  'compiler.sfcActionNameEmpty': "Action '{id}' name must be non-empty",
  'compiler.sfcActionMany': "Step '{id}' action '{action}' resolves to multiple actions",
  'compiler.sfcActionName': 'Action name must be an IEC identifier',
  'compiler.sfcActionKeyword': 'Action name may not be an IEC keyword',
  'compiler.sfcStepName': 'Step name must be an IEC identifier',
  'compiler.sfcStepKeyword': 'Step name may not be an IEC keyword',
  'compiler.sfcStepWritten': "Action '{id}' assigns to the step … '{member}', which is read only",
  'compiler.sfcBodyComment': "Action '{id}' body may not contain ST block-comment delimiters",
  'compiler.sfcBodyWord': "Action '{id}' body may not contain {word}",
  'compiler.sfcBodyBranch': "Action '{id}' body has {word} outside a valid branch",
  'compiler.sfcBodyUntil': "Action '{id}' body has UNTIL outside REPEAT",
  'compiler.sfcBodyUnmatched': "Action '{id}' body has unmatched {word}",
  'compiler.sfcBodyOpen': "Action '{id}' body has unclosed {word}",
  'compiler.sfcConditionComment': "Transition '{id}' condition may not contain comments",
  'compiler.sfcConditionSingle': "Transition '{id}' condition must be a single expression",
  'compiler.sfcConditionOpen': "Transition '{id}' condition has unbalanced parentheses",
  'compiler.sfcConditionClose': "Transition '{id}' condition has unmatched ')'",
  'compiler.boxOutputUnknown': "Function '{id}' output '{variable}' must reference a declared variable",
  'compiler.at.compilation': "Compilation of '{name}' failed: ",
  'compiler.at.cell': "LD rung '{rung}', cell {cell}: ",
  'compiler.at.fbdVariable': "FBD {section} variable '{name}': ",
  'compiler.at.variable': "{section} variable '{name}' ",
  'compiler.at.initialTime': 'has invalid TIME initialValue: ',
  'compiler.at.actionTime': "Step '{id}' {qualifier} action qualifier has an invalid time: ",
  'compiler.at.feed': "'{from}' cannot feed '{to}': ",
  'compiler.at.pin': "FBD block '{id}' ({type}): input '{pin}': ",
  'compiler.at.noValue': "Function block '{id}' has no value on {pin}: ",
  'compiler.at.noWire': "FBD block '{id}' ({type}) has nothing wired to {pin}: ",
  'compiler.at.block': "FBD block '{id}': ",
  'compiler.at.step': "SFC step '{id}': ",
  'compiler.at.transition': "SFC transition '{id}' condition: ",
  'compiler.at.action': "SFC action '{id}' body: ",
  'compiler.at.conditionInvalid': "Transition '{id}' condition is invalid: ",
  'compiler.at.actionInvalid': "Action '{id}' body is invalid: ",
  'compiler.at.rung': "LD rung '{rung}': ",
  'compiler.at.ilLine': 'IL line {line}: ',
  'compiler.at.ilLexer': 'IL lexer error at {position}: ',
  'compiler.at.ilParser': 'IL parse error at {position}: ',
  'compiler.at.lexer': 'Lexer error at {position}: ',
  'compiler.at.parser': 'Parse error at {position}: ',
  'compiler.generatedPosition': '(position in the generated Structured Text)',
} as const;

export const compilerMessageEs: Record<keyof typeof compilerMessageEn, string> = {
  'compiler.dateArithmetic':
    'El operador {operator} no acepta un DATE. Para los días entre dos fechas escriba (UDINT_TO_DINT(d) - UDINT_TO_DINT(e)) / ' +
    '86400 (hasta 68 años de diferencia); para el día siguiente: SEL(TRUE, d, UDINT_TO_DINT(d) + 86400). En LD o ' +
    'FBD, coloque un bloque escrito en texto ' +
    'estructurado que lo haga. Para una fecha con su hora use DATE_AND_TIME (DT): la diferencia de dos es un TIME, correcta hasta ' +
    '49 días',
  'compiler.dateMixedOperator':
    'El operador {operator} no puede mezclar un DATE con un {type}: un DATE cuenta segundos y un {type} cuenta milisegundos. Use ' +
    'solo valores DATE o, para una fecha con su hora, solo valores DATE_AND_TIME (DT): la diferencia de dos es un TIME, correcta ' +
    'hasta 49 días',
  'compiler.dateMixedFunction':
    '{name} no puede mezclar un DATE con un {type}: un DATE cuenta segundos y un {type} cuenta milisegundos. Use solo valores DATE ' +
    'o, para una fecha con su hora, solo valores DATE_AND_TIME (DT): la diferencia de dos es un TIME, correcta hasta 49 días',
  'compiler.noConversion':
    'No se puede usar un valor de tipo {from} donde se espera {to}. IEC 61131-3 convierte de forma implícita solo a un tipo más ' +
    'ancho de la misma clase, y ninguna función convierte {from} en {to}: declare ambos con el mismo tipo',
  'compiler.shiftReal':
    '{name} no acepta un valor de tipo {type} como IN: mueve los bits de un entero o de una cadena de bits. Para multiplicar o ' +
    'dividir por una potencia de dos use * o /, o conviértalo antes, por ejemplo con {type}_TO_DINT',
  'compiler.shiftBool':
    '{name} no acepta un valor de tipo {type} como IN: mueve los bits de un entero o de una cadena de bits. Use un entero o una ' +
    'cadena de bits, o conviértalo antes, por ejemplo con {type}_TO_WORD',
  'compiler.shiftText':
    '{name} no acepta un valor de tipo {type} como IN: mueve los bits de un entero o de una cadena de bits. Use un entero o una ' +
    'cadena de bits',
  'compiler.shiftCountConvert':
    'la cantidad N de {name} debe ser un entero y este es un valor de tipo {type}: use un entero, o conviértalo antes, por ejemplo ' +
    'con {type}_TO_INT',
  'compiler.shiftCount': 'la cantidad N de {name} debe ser un entero y este es un valor de tipo {type}: use un entero',
  'compiler.functionOutput':
    "El {section} '{variable}' de la FUNCTION {owner} no se conecta con quien la llama: todavía ninguna llamada a una función puede " +
    'enlazarlo ni leerlo. Devuelva el valor como resultado de la función, o use un FUNCTION_BLOCK',
  'compiler.expectedElsif':
    "Falta END_IF, que cierra el IF de la línea {line}, antes de '{found}'. ELSE IF abre un segundo IF con su propio END_IF: escriba ELSIF para seguir el primero",
  'compiler.splitWord': "Escriba {word} como una sola palabra, no '{found}'",
  'compiler.expectedCloser': "Falta {wanted}, que cierra el {word} de la línea {line}, antes de '{found}'",
  'compiler.expectedAssign': "Falta := después del nombre y se encontró '{found}': := da un valor a una variable; = solo compara",
  'compiler.expectedValue': "Falta un valor antes de '{found}': una variable, un número o una expresión",
  'compiler.expectedStatement': "Se esperaba una instrucción, como una asignación o un IF, y se encontró '{found}'",
  'compiler.expectedType': "Falta el tipo de la variable, por ejemplo BOOL o INT, antes de '{found}'",
  'compiler.expectedUnit':
    "El archivo debe seguir con VAR_GLOBAL, FUNCTION, FUNCTION_BLOCK, PROGRAM, TYPE o INTERFACE, y se encontró '{found}'",
  'compiler.il.operand': "Falta el operando antes de '{found}'",
  'compiler.il.operator': "Se esperaba un operador de IL, como LD o ST, y se encontró '{found}'",
  'compiler.oneExpression':
    "No se esperaba '{found}' después de la condición: es una sola expresión, así que una sus partes con un operador, como AND u OR",
  'compiler.expectedMember': "Falta el nombre de un miembro después del punto, antes de '{found}'",
  'compiler.expectedAddress': "Falta la dirección después de AT, por ejemplo %IX0.0, antes de '{found}'",
  'compiler.expectedBase': "Falta el nombre de un FUNCTION_BLOCK después de EXTENDS, antes de '{found}'",
  'compiler.expectedBounds': "Falta .. entre los límites del ARRAY, antes de '{found}'",
  'compiler.expectedCounter': "Falta la variable que cuenta las vueltas del FOR, antes de '{found}'",
  'compiler.expectedMethod': "Una INTERFACE solo contiene métodos: falta METHOD antes de '{found}'",
  'compiler.expectedTagEnd': "Falta }, que cierra la etiqueta, antes de '{found}'",
  'compiler.expectedAfter': "Falta {wanted} antes de '{found}'",
  'compiler.expectedName':
    "Se esperaba un nombre y se encontró '{found}'. Un nombre empieza con una letra y no es una palabra del lenguaje; si ya terminaron las declaraciones, falta END_VAR",
  'compiler.expected': "Falta {wanted} antes de '{found}'",
  'compiler.unexpectedCharacter': "El carácter '{character}' no es parte del lenguaje",
  'compiler.openComment': 'El comentario que se abre con {open} nunca se cierra con {close}',
  'compiler.openText': 'Falta el apóstrofo que cierra el texto antes del fin de la línea',
  'compiler.il.openText': 'Falta el apóstrofo que cierra el texto antes del fin de la línea',
  'compiler.openWideText': 'Faltan las comillas dobles que cierran el texto antes del fin de la línea',
  'compiler.openWideTextAtEnd': 'Faltan las comillas dobles que cierran el texto antes del final del archivo',
  'compiler.timeEmpty': 'Falta la duración después de #: escriba, por ejemplo, T#500ms o T#2s',
  'compiler.timeUnit': '{value} no tiene unidad: escriba {ms} o {s}',
  'compiler.timeOrder': '{value} no es una duración válida: escriba cada unidad una sola vez, de la mayor a la menor, por ejemplo T#1h30m',
  'compiler.timeFraction': '{value} no es una duración válida: solo la última parte puede tener decimales, por ejemplo T#1m30.5s',
  'compiler.invalidTime': '{value} no es una duración válida: escriba, por ejemplo, T#500ms o T#2s',
  'compiler.timeWhole': '{value} no es una cantidad entera de milisegundos: un TIME avanza de a 1 ms',
  'compiler.timeNegative': '{value} es negativo: un TIME va de 0 a 4294967295 ms',
  'compiler.timeRange': '{value} está fuera de rango: un TIME va de 0 a 4294967295 ms',
  'compiler.unknownIdentifierNear':
    "El nombre '{name}' no está declarado. Declárelo en un bloque VAR o, en un diagrama, en sus declaraciones. Nombres parecidos:",
  'compiler.unknownIdentifier': "El nombre '{name}' no está declarado. Declárelo en un bloque VAR o, en un diagrama, en sus declaraciones",
  'compiler.unknownType': "El tipo '{type}' de la declaración de '{name}' no existe",
  'compiler.noFunctionNear': "No existe la función '{name}'. Nombres parecidos:",
  'compiler.noFunction': "No existe la función '{name}'",
  'compiler.noCallNear': "No existe ninguna función ni instancia de bloque de función '{name}'. Nombres parecidos:",
  'compiler.noCall': "No existe ninguna función ni instancia de bloque de función '{name}'",
  'compiler.unknownMember': "'{owner}' no tiene ningún miembro '{member}'. Tiene:",
  'compiler.callOfBlock':
    "'{name}' es un bloque de función, no una función: declare una instancia, por ejemplo '{example}' en VAR, y llame a",
  'compiler.declaredTwice': "El nombre '{name}' ya está declarado",
  'compiler.unusedVariable': "La variable '{name}' de {kind} {owner} está declarada y nunca se usa",
  'compiler.missingParameter': "La llamada a la función '{name}' no tiene su parámetro '{parameter}'",
  'compiler.noParameter': "La función '{name}' no tiene ningún parámetro de entrada '{parameter}'",
  'compiler.notParameterOf': "'{instance}' ({type}) no tiene ningún parámetro '{parameter}'",
  'compiler.noProgram': 'No hay ningún programa: escriba uno entre PROGRAM y END_PROGRAM',
  'compiler.assignConstant': "No se puede asignar un valor a la constante '{name}'",
  'compiler.convert':
    'No se puede usar un valor de tipo {from} donde se espera {to}. IEC 61131-3 convierte de forma implícita solo a un tipo más ancho de la misma clase: conviértalo de forma explícita, por ejemplo con {conversion}',
  'compiler.convertText':
    'No se puede usar un valor de tipo {from} donde se espera {to}. STRING y WSTRING son texto, e IEC 61131-3 convierte entre un texto y un número, un BOOL o un tiempo solo con una función',
  'compiler.textLiteral':
    "No se puede asignar un texto {kind} a '{name}', que es {type}: un texto STRING va entre apóstrofos y uno WSTRING entre comillas dobles",
  'compiler.notText': "No se puede asignar a '{name}', de tipo {type}, un valor que no es un texto",
  'compiler.textMix': "No se puede asignar a '{name}', de tipo {type}, un texto del otro tipo: STRING y WSTRING no se mezclan",
  'compiler.initialValue': "'{name}', de tipo {type}, no puede tener el valor inicial",
  'compiler.wideCompare': 'Todavía no se puede comparar un WSTRING',
  'compiler.condition': 'Una condición debe ser BOOL y esta es {type}: compárela, por ejemplo',
  'compiler.operatorNumbers': 'El operador {operator} acepta números y este valor es BOOL',
  'compiler.operatorBits': 'El operador {operator} acepta BOOL o cadenas de bits y este valor es {type}',
  'compiler.compareBool': 'No se puede comparar un BOOL con un valor de tipo {type}',
  'compiler.constantRange': 'La constante {constant} no cabe en {type} (de {low} a {high})',
  'compiler.contactEmpty': "El contacto '{id}' no tiene variable: elija una variable BOOL declarada",
  'compiler.contact': "El contacto '{id}' necesita una variable BOOL declarada, y '{variable}' no lo es",
  'compiler.contactOutput': "El contacto '{id}' necesita una salida BOOL de un bloque de función, y '{variable}' no lo es",
  'compiler.coilEmpty': "La bobina '{id}' no tiene variable: elija una variable BOOL declarada",
  'compiler.coilUndeclared': "La bobina '{id}' necesita una variable declarada, y '{variable}' no lo está",
  'compiler.coilType': "La bobina '{id}' necesita una variable BOOL, y '{variable}' es de otro tipo",
  'compiler.coilInput': "La bobina '{id}' no puede escribir '{variable}', que es una entrada (VAR_INPUT)",
  'compiler.blockInstance': "La instancia '{instance}' del bloque de función '{id}' debe estar declarada con el tipo {type}",
  'compiler.blockPower':
    "La entrada '{port}' del bloque de función '{id}' no puede tomar la energía del peldaño: solo puede una entrada BOOL",
  'compiler.blockTime': "La entrada '{port}' del bloque de función '{id}' debe ser una duración, por ejemplo T#500ms",
  'compiler.blockInput': "La entrada '{port}' del bloque de función '{id}' debe ser un valor o una variable de tipo {type}",
  'compiler.boxOutput': "La caja de función '{id}' ({name}) necesita una variable de salida",
  'compiler.operandEmpty': "La entrada {pin} de la caja de función '{id}' ({name}) está vacía",
  'compiler.operandUnknown':
    "La entrada {pin} de la caja de función '{id}' ({name}) tiene '{operand}', que no es una variable declarada ni un valor",
  'compiler.coilAndBox': "Más de un elemento escribe '{name}': una bobina ({coil}) y una caja de función ({box})",
  'compiler.writtenTwice':
    "Más de un elemento escribe '{name}': use una sola bobina, con sus condiciones en ramas en paralelo, o una bobina de activación y " +
    'otra de desactivación en dos peldaños',
  'compiler.branchEmpty': 'Peldaño {rung}, fila {row}: este camino de la rama no tiene ningún elemento. Ponga uno o quite la rama',
  'compiler.branchWire': 'Peldaño {rung}, fila {row}, columna {column}: el camino de la rama no tiene cable aquí',
  'compiler.variableType': "el tipo '{type}' no se admite en LD",
  'compiler.variableArea': 'su dirección debe comenzar con {area}',
  'compiler.variableAddress': 'su dirección no es válida: {address}',
  'compiler.address': 'Esta dirección no es válida: {address}',
  'compiler.bitAddress': 'La dirección de un solo bit es para una variable BOOL',
  'compiler.workAddress': 'El programa ya usa esa dirección %M para su memoria de trabajo',
  'compiler.blockAddress': "El bloque '{name}' no lleva dirección",
  'compiler.blockInitial': "El bloque '{name}' no lleva valor inicial",
  'compiler.initialNone': 'en esta sección no lleva valor inicial',
  'compiler.initialLiteral': 'su valor inicial debe ser un literal {type}',
  'compiler.initialNotLiteral': "su valor inicial '{value}' no es un literal {type}",
  'compiler.initialRange': "su valor inicial '{value}' no cabe en {type} (de {low} a {high})",
  'compiler.initialInteger': 'su valor inicial debe ser un entero que quepa en {type}',
  'compiler.initialReal': 'su valor inicial debe ser un número {type}',
  'compiler.initialType': 'su valor inicial debe ser {type}',
  'compiler.initialUnsupported': 'el tipo {type} no lleva valor inicial',
  'compiler.initialNotTime': "su valor inicial '{value}' comienza como un tiempo y no lo es",
  'compiler.sfcComment': 'El comentario de la variable {name} no puede contener (* ni *)',
  'compiler.fbdComment': 'su comentario no puede contener (* ni *)',
  'compiler.variableComment': 'su comentario no puede contener (* ni *)',
  'compiler.ldName': "El nombre '{name}' ({section}) no es un identificador, o es una palabra reservada",
  'compiler.ldTypeName': "El tipo '{type}' ({section}) no es un identificador",
  'compiler.fbdName': 'su nombre no es un identificador',
  'compiler.fbdTypeName': "'{type}' no es el nombre de un tipo",
  'compiler.fbdLocalAddress': 'una variable local no lleva dirección',
  'compiler.sfcName': 'El nombre de la variable ({section}) debe ser un identificador',
  'compiler.sfcKeyword': 'El nombre de la variable ({section}) es una palabra reservada',
  'compiler.sfcTypeName': 'El tipo de la variable {name} no es un identificador',
  'compiler.outsideBranch':
    'Peldaño {rung}, fila {row}, columna {column}: ningún cable llega a este elemento. Muévalo a un cable o elimínelo',
  'compiler.branchDead':
    'Peldaño {rung}, fila {row}, columna {column}: aquí comienza una rama y ningún cable lleva energía. Quite la rama o comiéncela ' +
    'en un camino que tenga energía',
  'compiler.rungWire': 'Peldaño {rung}, fila 1, columna {column}: la primera fila no tiene cable aquí',
  'compiler.looseWire':
    'Peldaño {rung}, fila {row}, columna {column}: esta celda no está en ninguna rama, así que no debe tener cable ni elemento',
  'compiler.declaredAgain': "La variable '{name}' está declarada dos veces",
  'compiler.declaredCase': "La variable '{name}' ya está declarada: las mayúsculas no distinguen dos nombres",
  'compiler.sfcDeclaredAgain': "La variable '{name}' ya está declarada",
  'compiler.sfcNoInitial': 'El diagrama no tiene paso inicial: agregue uno desde la caja de herramientas',
  'compiler.hexLiteral': 'El literal hexadecimal 0x{digits} no es de IEC 61131-3: escriba 16#{digits}',
  'compiler.realLiteral': 'El literal real {literal} no es de IEC 61131-3 (hace falta una fracción antes del exponente): escriba {right}',
  'compiler.narrowingRealStrict':
    'Conversión implícita de LREAL a REAL: el valor se redondea a precisión simple (unos 7 dígitos significativos) y una magnitud ' +
    'mayor que 3.4e38 pasa a ser infinita; use LREAL_TO_REAL si eso es lo que quiere. Es un error porque compiler.strictTypes está ' +
    'activado',
  'compiler.narrowingReal':
    'Conversión implícita de LREAL a REAL: el valor se redondea a precisión simple (unos 7 dígitos significativos) y una magnitud ' +
    'mayor que 3.4e38 pasa a ser infinita; use LREAL_TO_REAL si eso es lo que quiere',
  'compiler.narrowingStrict':
    'Conversión implícita de {from} a {to}: un valor que no cabe conserva solo sus {bits} bits más bajos; use una conversión explícita ' +
    'si eso es lo que quiere. Es un error porque compiler.strictTypes está activado',
  'compiler.narrowing':
    'Conversión implícita de {from} a {to}: un valor que no cabe conserva solo sus {bits} bits más bajos; use una conversión explícita ' +
    'si eso es lo que quiere',
  'compiler.unreachable':
    'Esta instrucción nunca se ejecuta: la instrucción anterior sale de la lista (RETURN, EXIT o CONTINUE, o un IF o CASE que siempre ' +
    'sale)',
  'compiler.writeOnly': "La variable '{name}' de {kind} {owner} se escribe y nunca se lee",
  'compiler.watchdogReset':
    'WATCHDOG_RESET() no hace nada: el runtime alimenta el watchdog del hardware después de cada ciclo completo, así que un programa no ' +
    'necesita ni puede hacerlo; quite la llamada (no es un control de seguridad)',
  'compiler.optimizationIgnored':
    "compiler.optimization '{level}' no cambia nada: el compilador tiene un solo generador de código y produce el mismo código en todos " +
    "los niveles; use 'none'",
  'compiler.notListed': "'{file}' no se compila: no está en src ni en una carpeta incluida en libraries de zplc.json",
  'compiler.programNotRun':
    "El programa '{name}' no se compila, así que su código no se comprobó: ninguna tarea lo ejecuta; nómbrelo en los programas de una " +
    'tarea de zplc.json',
  'compiler.blockNotUsed':
    "El bloque de función '{name}' no se compila, así que su código no se comprobó: ningún programa lo usa; úselo en un programa que " +
    'ejecute una tarea',
  'compiler.globalListNotRead':
    "La compilación no lee '{file}', así que los programas no pueden usar las variables que declara. Para usarlas, pase su texto a un " +
    "archivo nuevo de texto estructurado de src, por ejemplo '{target}'",
  'compiler.rungEmpty': "El peldaño '{rung}' está vacío: no hace nada",
  'compiler.rungLost': "El peldaño '{rung}' no escribe nada: no tiene bobina, así que su resultado se pierde",
  'compiler.contactBare': "El contacto '{id}' no tiene efecto: un cable sin elementos pasa en paralelo con él",
  'compiler.contactAfter': "El contacto '{id}' está después de la bobina: no actúa sobre ella. Ponga las condiciones antes de la bobina",
  'compiler.secondInitial': "El paso '{id}' es un segundo paso inicial: el diagrama comienza con los dos activos",
  'compiler.stepUnreached': "El paso '{id}' nunca está activo: ninguna transición llega a él",
  'compiler.writtenByTwo':
    "El bloque FBD '{id}' ({type}) escribe '{name}', que también escribe otro bloque: solo cuenta el último que se ejecuta. Escríbala " +
    'en un solo lugar',
  'compiler.noPriority':
    "La transición '{id}' sale del mismo paso que la transición '{other}' y ninguna prioridad dice cuál se prueba primero: decide el " +
    'orden del archivo. Dé a cada una su propia prioridad',
  'compiler.wireNotReadPins':
    "Bloque FBD '{id}' ({type}): no lee la entrada '{pin}', así que el cable que llega a ella no hace nada. Quite el cable o llévelo a " +
    '{pins}',
  'compiler.wireNotReadChain':
    "Bloque FBD '{id}' ({type}): no lee la entrada '{pin}', así que el cable que llega a ella no hace nada. Quite el cable o encadene " +
    'otro bloque {type}: cada uno lee dos',
  'compiler.wireNotReadNot':
    "Bloque FBD '{id}' ({type}): no lee la entrada '{pin}', así que el cable que llega a ella no hace nada. Un NOT tiene una sola " +
    'entrada: elimine el bloque y ponga un NOT nuevo en su lugar',
  'compiler.sfcTimePrefix': "El tiempo de una acción {qualifier} del paso '{id}' se escribe {right}, y dice {time}",
  'compiler.sfcAlias': "Dos pasos comparten el nombre '{alias}': cámbielo en uno de los dos",
  'compiler.branchInvalidId': "Una rama del peldaño '{rung}' no es válida ('{branch}' en el archivo): quítela y dibújela de nuevo",
  'compiler.branchInvalid': "Una rama del peldaño '{rung}' no es válida: quítela y dibújela de nuevo",
  'compiler.wireNotRead':
    "Bloque FBD '{id}' ({type}): no lee la entrada '{pin}', así que el cable que llega a ella no hace nada. Quite el cable",
  'compiler.wireEndGone': 'un extremo del cable no está en el diagrama',
  'compiler.wireOutputs': 'dos salidas no se unen: un cable une una salida con una entrada',
  'compiler.wireEnds': 'un cable une una salida con una entrada',
  'compiler.wireTaken': "la entrada '{pin}' ya tiene un cable: una entrada tiene un solo origen",
  'compiler.selectsNoString': '{name} no elige entre textos STRING; use un IF en texto estructurado',
  'compiler.pinNumber': "la entrada '{pin}' es {type}; {block} toma un número (un entero o un real)",
  'compiler.pinInteger': "la entrada '{pin}' es {type}; {block} toma un entero",
  'compiler.pinBits': "la entrada '{pin}' es {type}; {block} toma una cadena de bits (BYTE, WORD, DWORD o LWORD)",
  'compiler.constantInto': 'una constante entera no entra en {to}',
  'compiler.constantOwnType': 'una constante entera es un número y {to} solo toma su propio tipo: escriba un valor {to} o conviértalo',
  'compiler.realToInteger':
    '{from} es un número real, y IEC 61131-3 no convierte un real en un entero por sí sola; conviértalo, por ejemplo con {conversion}',
  'compiler.pinConvert':
    '{from} no se convierte por sí solo en {to}: IEC 61131-3 solo pasa a un tipo más amplio de la misma clase; conviértalo, por ' +
    'ejemplo con {conversion}',
  'compiler.pinConvertAny':
    '{from} no se convierte por sí solo en {to}: IEC 61131-3 solo pasa a un tipo más amplio de la misma clase; conviértalo',
  'compiler.effectNoStart': 'el temporizador nunca arranca',
  'compiler.effectNoTime': 'el tiempo es cero, así que el temporizador no espera',
  'compiler.effectNoCount': 'el contador nunca cuenta',
  'compiler.effectLimit': 'el límite es cero, así que {output} es TRUE desde el principio',
  'compiler.effectNoLoad': 'el contador no tiene nada que cargar',
  'compiler.effectNoEdge': 'el bloque nunca ve un flanco',
  'compiler.fbdUnknown': "El bloque '{id}' ({type}) no existe: elija uno de la caja de herramientas o declárelo en el proyecto",
  'compiler.fbdUnwired': "La entrada '{port}' del bloque '{id}' ({type}) no está cableada",
  'compiler.fbdNoVariable': "El bloque '{id}' ({type}) no tiene variable",
  'compiler.fbdNoInstance': "El bloque '{id}' ({type}) no tiene nombre de instancia",
  'compiler.fbdNoInputs': "El bloque '{id}' ({type}) no tiene entradas",
  'compiler.fbdMixed': "Las entradas del bloque '{id}' ({type}) mezclan BOOL con {other}",
  'compiler.sfcNoCondition': "La transición '{id}' no tiene condición",
  'compiler.sfcUnknownStep': "La transición '{id}' nombra el paso '{step}', que no existe",
  'compiler.sfcNoAction': "La acción '{action}' del paso '{id}' no existe",
  'compiler.sfcActionTime': "El calificador {qualifier} de una acción del paso '{id}' necesita un tiempo, por ejemplo T#2s",
  'compiler.sfcEmptyAction': "La acción '{id}' no tiene instrucciones",
  'compiler.sfcStepTwice': "Hay dos pasos con el nombre '{name}': dé a cada paso un nombre distinto",
  'compiler.il.undeclared': "'{name}' no está declarado: declárelo en un bloque VAR de este programa",
  'compiler.il.memberType':
    "no se puede determinar el tipo de '{value}': {type} no tiene ningún miembro '{member}' que quepa en el acumulador",
  'compiler.il.mnemonic': "'{name}' no es un operador de IL",
  'compiler.il.noLoad': '{operator} usa el acumulador antes de que un LD lo cargue',
  'compiler.il.label': "{operator} salta a la etiqueta '{label}', que no existe",
  'compiler.il.labelTwice': "la etiqueta '{label}' ya está en la línea {first}",
  'compiler.il.boolNeeded': '{operator} necesita un acumulador BOOL y este tiene {type}',
  'compiler.il.store': "{operator} guarda un acumulador {from} en '{name}', que es {to}",
  'compiler.il.combine': "{operator} no puede combinar un acumulador {from} con '{name}', que es {to}",
  'compiler.il.input': "'{input}' no es una entrada de '{name}' ({type})",
  'compiler.il.closed': 'el paréntesis de {operator}( nunca se cierra',
  'compiler.il.opened': 'el paréntesis ) no cierra ninguno',
  'compiler.il.variable': "{operator} necesita una variable y '{value}' es un valor",
  'compiler.il.boolVariable': "{operator} necesita una variable BOOL y '{name}' es {type}",
  'compiler.test.signalNoTask':
    'no existe la señal {signal}: ninguna tarea ejecuta un programa {program} (los nombres distinguen mayúsculas y minúsculas)',
  'compiler.test.signal': 'el programa no tiene la señal {signal}',
  'compiler.test.align': '{place} debe ser múltiplo de tickMs',
  'compiler.test.integer': '{place} debe ser un entero, cero o mayor',
  'compiler.test.boolean': '{place} debe ser true o false',
  'compiler.test.bool': '{signal} debe ser una señal BOOL de {region}',
  'compiler.test.keys': '{place} tiene nombres que una prueba no usa',
  'compiler.test.signalName': '{place} debe ser una señal escrita como Programa.Variable, o el nombre de una global',
  'compiler.test.duration': 'durationMs debe ser mayor que cero y múltiplo de tickMs',
  'compiler.test.window': '{place} termina después de durationMs',
  'compiler.sfcActionUnnamed': "Una acción del paso '{id}' no tiene nombre",
  'compiler.sfcActionNameEmpty': "La acción '{id}' no tiene nombre",
  'compiler.sfcActionMany': "El paso '{id}' ejecuta la acción '{action}' y hay más de una con ese nombre: dé a cada una un nombre distinto",
  'compiler.sfcActionName': 'El nombre de una acción lleva solo letras, dígitos y guiones bajos, y no empieza con un dígito',
  'compiler.sfcActionKeyword': 'El nombre de una acción no puede ser una palabra del lenguaje, como IF',
  'compiler.sfcStepName': 'El nombre de un paso lleva solo letras, dígitos y guiones bajos, y no empieza con un dígito',
  'compiler.sfcStepKeyword': 'El nombre de un paso no puede ser una palabra del lenguaje, como IF',
  'compiler.sfcStepWritten': "La acción '{id}' escribe '{member}', que solo se puede leer",
  'compiler.sfcBodyComment': "La acción '{id}' no puede llevar comentarios entre (* y *)",
  'compiler.sfcBodyWord': "La acción '{id}' no puede llevar {word}",
  'compiler.sfcBodyBranch': "En la acción '{id}', {word} está fuera de un IF o de un CASE",
  'compiler.sfcBodyUntil': "En la acción '{id}', UNTIL está fuera de un REPEAT",
  'compiler.sfcBodyUnmatched': "En la acción '{id}', {word} no cierra nada",
  'compiler.sfcBodyOpen': "En la acción '{id}' falta cerrar {word}",
  'compiler.sfcConditionComment': "La condición de la transición '{id}' no puede llevar comentarios",
  'compiler.sfcConditionSingle': "La condición de la transición '{id}' debe ser una sola expresión, sin := ni punto y coma",
  'compiler.sfcConditionOpen': "En la condición de la transición '{id}' falta cerrar un paréntesis",
  'compiler.sfcConditionClose': "En la condición de la transición '{id}' sobra un paréntesis de cierre",
  'compiler.boxOutputUnknown': "La salida de la caja de función '{id}' necesita una variable declarada, y '{variable}' no lo está",
  'compiler.at.compilation': "No se pudo compilar '{name}': ",
  'compiler.at.cell': "Peldaño '{rung}', celda {cell}: ",
  'compiler.at.fbdVariable': "Variable '{name}' ({section}): ",
  'compiler.at.variable': "Variable '{name}' ({section}): ",
  'compiler.at.initialTime': 'su valor inicial no es un tiempo válido: ',
  'compiler.at.actionTime': "El tiempo de una acción {qualifier} del paso '{id}' no es válido: ",
  'compiler.at.feed': "'{from}' no puede llegar a '{to}': ",
  'compiler.at.pin': "Entrada '{pin}' del bloque '{id}' ({type}): ",
  'compiler.at.noValue': "El bloque de función '{id}' no tiene valor en {pin}: ",
  'compiler.at.noWire': "El bloque '{id}' ({type}) no tiene cable en {pin}: ",
  'compiler.at.block': "Bloque '{id}': ",
  'compiler.at.step': "Paso '{id}': ",
  'compiler.at.transition': "Condición de la transición '{id}': ",
  'compiler.at.action': "Instrucciones de la acción '{id}': ",
  'compiler.at.conditionInvalid': "La condición de la transición '{id}' no es válida: ",
  'compiler.at.actionInvalid': "Las instrucciones de la acción '{id}' no son válidas: ",
  'compiler.at.rung': "Peldaño '{rung}': ",
  'compiler.at.ilLine': 'Línea {line}: ',
  'compiler.at.ilLexer': 'Línea y columna {position}: ',
  'compiler.at.ilParser': 'Línea y columna {position}: ',
  'compiler.at.lexer': 'línea y columna {position}: ',
  'compiler.at.parser': 'línea y columna {position}: ',
  'compiler.generatedPosition': '(posición en el texto estructurado generado)',
};
