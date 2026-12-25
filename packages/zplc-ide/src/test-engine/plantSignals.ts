/** The signals a scenario on a plant of 2.0 binds without naming them: the program must have them with these names. */
export const PLANT_SIGNALS = {
  'motor-v1': { command: 'MotorPlant.Command', atSpeed: 'MotorPlant.AtSpeed' },
  'conveyor-v1': {
    beltCommand: 'Conveyor.BeltCommand',
    diverterCommand: 'Conveyor.DiverterCommand',
    partAtClassifier: 'Conveyor.PartAtClassifier',
    metalDetected: 'Conveyor.MetalDetected',
    partAtDiverter: 'Conveyor.PartAtDiverter',
    jamDetected: 'Conveyor.JamDetected',
  },
  'tank-v1': { pump: 'TankLevel.Pump', levelLow: 'TankLevel.LevelLow', levelHigh: 'TankLevel.LevelHigh' },
  'pedestrian-v1': { pedRequest: 'PedestrianCrossing.PedRequest', pedWalk: 'PedestrianCrossing.PedWalk' },
} as const;
