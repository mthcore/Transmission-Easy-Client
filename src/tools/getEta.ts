import { getMessageList } from './i18n';

/** Suffixes for weeks, days, hours, minutes and seconds */
export const timeUnits = (): string[] => getMessageList('timeOutList', ['w', 'd', 'h', 'm', 's']);

const getEta = (eta: number): string => {
  // Transmission sentinels: -1 = not available / infinite, -2 = unknown
  if (eta === -1) return '∞';
  if (eta < 0) return '?';
  let day = Math.floor(eta / 60 / 60 / 24);
  const week = Math.floor(day / 7);
  const hour = Math.floor((eta - day * 60 * 60 * 24) / 60 / 60);
  const minutes = Math.floor((eta - day * 60 * 60 * 24 - hour * 60 * 60) / 60);
  const seconds = Math.floor(eta - day * 60 * 60 * 24 - hour * 60 * 60 - minutes * 60);
  day = Math.floor(eta / 60 / 60 / 24 - 7 * week);
  if (week > 10) {
    return '∞';
  }
  const timeAgoList = timeUnits();
  let result = '';
  if (week > 0) {
    result = week + timeAgoList[0] + ' ' + day + timeAgoList[1];
  } else if (day > 0) {
    result = day + timeAgoList[1] + ' ' + hour + timeAgoList[2];
  } else if (hour > 0) {
    result = hour + timeAgoList[2] + ' ' + minutes + timeAgoList[3];
  } else if (minutes > 0) {
    result = minutes + timeAgoList[3] + ' ' + seconds + timeAgoList[4];
  } else if (seconds > 0) {
    result = seconds + timeAgoList[4];
  }
  return result;
};

export default getEta;
