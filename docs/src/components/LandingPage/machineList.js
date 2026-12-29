/**
 * The machines of the gallery: five of the scenes that ship, with the points of the plant map that each one reads and drives
 * (packages/zplc-ide/plant-scenes/<id>/plant-map.json; landing.test.js compares them). Their names and tasks are texts of the page.
 */
export const MACHINES = [
  {
    id: 'colour-separation',
    sensors: ['Start', 'Waiting', 'IsRed', 'Extended', 'Retracted'],
    commands: ['RunIn', 'RunOut', 'RunSide', 'Hold', 'Push', 'Busy', 'Done'],
  },
  {
    id: 'balanced-production-line',
    sensors: ['Start', 'Gate', 'EyeA', 'EyeB', 'ReadyA', 'DoneA', 'ReadyB', 'DoneB'],
    commands: ['RunInfeed', 'RunBranch', 'RunOutA', 'RunOutB', 'Divert', 'FeedA', 'StartA', 'FeedB', 'StartB', 'Green'],
  },
  {
    id: 'stacker-crane-warehouse',
    sensors: ['Start', 'Req1', 'Req2', 'Req3', 'InEye', 'InPos', 'Raised', 'Centre', 'AtLeft', 'AtRight', 'Loaded'],
    commands: ['Bay', 'Level', 'Raise', 'ForkLeft', 'ForkRight', 'BeltRight', 'RunIn', 'RunOut', 'Green'],
  },
  {
    id: 'three-axis-palletizing',
    sensors: ['XPos', 'YPos', 'ZPos', 'Gripped', 'Start', 'EyePick'],
    commands: ['XCmd', 'YCmd', 'ZCmd', 'Grip', 'RunBelt', 'Emit', 'Hold', 'Green', 'Amber'],
  },
  {
    id: 'tank-level-control',
    sensors: ['LevelRaw', 'SetPointRaw', 'DrainRaw'],
    commands: ['FillCmd', 'DrainCmd', 'LevelShown', 'Green'],
  },
];
