/** P6 G6 Security Lab: the scenario list, in run order. */
import type { Scenario } from './kit.ts';
import { L09, L10, L11 } from './scenarios-adv.ts';
import { L01, L02, L03, L04, L05 } from './scenarios-basic.ts';
import { L06, L07, L08 } from './scenarios-fees.ts';

export const ALL: Scenario[] = [L01, L02, L03, L04, L05, L06, L07, L08, L09, L10, L11];
