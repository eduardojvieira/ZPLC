PROGRAM CountedQueue
VAR_INPUT
    Start  AT %I0.0 : BOOL;  (* StartButton.pressed: start the batch *)
    (* EyeIn.detect: sees each box that has been loaded *)
    EyeIn  AT %I0.1 : BOOL;
    (* EyeOut.detect: sees each box about to be unloaded *)
    EyeOut AT %I0.2 : BOOL;
END_VAR
VAR_OUTPUT
    Run  AT %Q0.0 : BOOL;    (* Belt1.run: run the belt *)
    Emit AT %Q0.1 : BOOL;    (* Emitter1.emit: put one box on the belt *)
    Done AT %Q0.2 : BOOL;    (* DoneLight.lit: lit when the batch is finished *)
END_VAR

END_PROGRAM
