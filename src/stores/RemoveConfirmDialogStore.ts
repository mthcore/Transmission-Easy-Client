import { types } from 'mobx-state-tree';
import BaseDialogStore from './BaseDialogStore';

const RemoveConfirmDialogStore = types.compose(
  'RemoveConfirmDialogStore',
  BaseDialogStore,
  types.model({
    type: types.literal('removeConfirm'),
    torrentIds: types.array(types.number),
    deleteData: types.optional(types.boolean, false),
  })
);

export default RemoveConfirmDialogStore;
