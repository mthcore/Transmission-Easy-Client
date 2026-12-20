import type { Instance } from 'mobx-state-tree';
import { types } from 'mobx-state-tree';
import BaseDialogStore from './BaseDialogStore';

const SpeedLimitDialogStore = types.compose(
  'SpeedLimitDialogStore',
  BaseDialogStore,
  types.model({
    type: types.literal('speedLimit'),
    direction: types.enumeration(['download', 'upload']),
    /** Which limit the menu was showing: the temporary ones can end meanwhile */
    isAlt: types.boolean,
  })
);

export type ISpeedLimitDialogStore = Instance<typeof SpeedLimitDialogStore>;
export default SpeedLimitDialogStore;
