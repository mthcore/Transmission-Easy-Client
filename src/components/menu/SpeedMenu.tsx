import type { ReactNode } from 'react';
import React from 'react';
import * as ContextMenu from '@radix-ui/react-context-menu';
import { observer } from 'mobx-react';
import { speedToStr } from '../../tools/format';
import useRootStore from '../../hooks/useRootStore';
import { SPEED_LIMIT_UNIT } from '../../stores/ClientStore';
import { getSpeedChoices, getSpeedLimit, setSpeedLimit } from '../../tools/speedLimits';
import type { SpeedType } from '../../tools/speedLimits';
import report from '../../tools/reportAction';
import { getMessage } from '../../tools/i18n';

// Keeps the menu off the bar it is opened from
const ABOVE_FOOTER = { bottom: 36 };

interface SpeedContextMenuProps {
  children: ReactNode;
  type: SpeedType;
}

const SpeedContextMenu = observer(({ children, type }: SpeedContextMenuProps) => {
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <SpeedMenuContent type={type} />
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
});

interface SpeedMenuContentProps {
  type: SpeedType;
}

const SpeedMenuContent = observer(({ type }: SpeedMenuContentProps) => {
  const rootStore = useRootStore();
  const client = rootStore?.client;
  const settings = client?.settings;

  const isAltSpeed = !!settings?.altSpeedEnabled;

  const getSpeedLimitEnabled = (): boolean => {
    if (isAltSpeed) {
      return true;
    }
    if (type === 'download') {
      return settings?.downloadSpeedLimitEnabled || false;
    } else if (type === 'upload') {
      return settings?.uploadSpeedLimitEnabled || false;
    }
    return false;
  };

  const handleUnlimited = () => {
    if (type === 'download') {
      if (isAltSpeed) {
        report(client?.setAltSpeedEnabled(false));
      } else {
        report(client?.setDownloadSpeedLimitEnabled(false));
      }
    } else if (type === 'upload') {
      if (isAltSpeed) {
        report(client?.setAltSpeedEnabled(false));
      } else {
        report(client?.setUploadSpeedLimitEnabled(false));
      }
    }
  };

  const handleCustom = () => {
    rootStore?.createDialog({ type: 'speedLimit', direction: type, isAlt: isAltSpeed });
  };

  const speedLimit = settings ? getSpeedLimit(settings, type, isAltSpeed) : 0;
  const speedLimitEnabled = getSpeedLimitEnabled();

  return (
    <ContextMenu.Content className="context-menu" collisionPadding={ABOVE_FOOTER}>
      <ContextMenu.Item className="context-menu-item" onSelect={handleUnlimited}>
        {settings && !speedLimitEnabled && <span className="context-menu-check">●</span>}
        {getMessage('MENU_UNLIMITED')}
      </ContextMenu.Item>

      {settings && (
        <>
          <ContextMenu.Separator className="context-menu-separator" />
          {getSpeedChoices(speedLimit).map((speed) => {
            const selected = speedLimitEnabled && speed === speedLimit;
            const isDefault = speed === speedLimit;
            return (
              <ContextMenu.Item
                key={`speed-${speed}`}
                className="context-menu-item"
                onSelect={() => client && report(setSpeedLimit(client, type, isAltSpeed, speed))}
              >
                {selected && <span className="context-menu-check">●</span>}
                {isDefault ? (
                  <b>{speedToStr(speed * SPEED_LIMIT_UNIT)}</b>
                ) : (
                  speedToStr(speed * SPEED_LIMIT_UNIT)
                )}
              </ContextMenu.Item>
            );
          })}
          <ContextMenu.Separator className="context-menu-separator" />
          <ContextMenu.Item className="context-menu-item" onSelect={handleCustom}>
            {`${getMessage('DT_CUSTOM')}…`}
          </ContextMenu.Item>
        </>
      )}
    </ContextMenu.Content>
  );
});

export default SpeedContextMenu;
