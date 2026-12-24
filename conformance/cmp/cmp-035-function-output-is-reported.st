FUNCTION Split : INT
VAR_INPUT x : INT; END_VAR
VAR_OUTPUT rest : INT; END_VAR
  rest := x MOD 10;
  Split := x / 10;
END_FUNCTION

PROGRAM FunctionOutput
VAR
  tens AT %QW0 : INT;
END_VAR
  tens := Split(42);
END_PROGRAM
