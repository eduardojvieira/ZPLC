import type { Journey } from '../journeys';
import { journeysFeedBoardClose } from './feedBoardClose';
import { journeysCleanStart } from './cleanStart';
import { journeysJrn001Learner } from './jrn001Learner';
import { journeysJrn003Teacher } from './jrn003Teacher';
import { journeysJrn005Assistant } from './jrn005Assistant';
import { journeysJrn005Mcp } from './jrn005Mcp';
import { journeysNoLostWork } from './noLostWork';

/** The journeys of spec 014 (release quality): the automated golden journeys of JRN-005, and the window close of a fed board. */
export const JOURNEYS_014: Journey[] = [
  ...journeysJrn001Learner,
  ...journeysJrn003Teacher,
  ...journeysJrn005Assistant,
  ...journeysJrn005Mcp,
  ...journeysFeedBoardClose,
  ...journeysCleanStart,
  ...journeysNoLostWork,
];
