PROGRAM CarPark
VAR_INPUT
    CarIn AT %I0.0 : BOOL;
    CarOut AT %I0.1 : BOOL;
    Clear AT %I0.2 : BOOL;
END_VAR
VAR_OUTPUT Full AT %QX0.0 : BOOL; Empty AT %QX0.1 : BOOL; END_VAR
VAR Cars : CTUD; END_VAR
Cars(CU := CarIn AND NOT Cars.QU, CD := CarOut AND NOT Cars.QD, R := Clear, LD := FALSE, PV := 3);
Full := Cars.QU;
Empty := Cars.QD;
END_PROGRAM
