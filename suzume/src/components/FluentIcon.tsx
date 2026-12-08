import { Icon } from "@iconify/react";
import arrowLeft from "@iconify-icons/fluent/arrow-left-16-regular";
import check from "@iconify-icons/fluent/checkmark-circle-16-regular";
import copy from "@iconify-icons/fluent/copy-16-regular";
import eye from "@iconify-icons/fluent/eye-16-regular";
import eyeOff from "@iconify-icons/fluent/eye-off-16-regular";
import keyRound from "@iconify-icons/fluent/key-16-regular";
import lock from "@iconify-icons/fluent/lock-closed-16-regular";
import shieldCheck from "@iconify-icons/fluent/shield-checkmark-16-regular";
import smartphone from "@iconify-icons/fluent/phone-16-regular";
import userRound from "@iconify-icons/fluent/person-16-regular";
import chevronRight from "@iconify-icons/fluent/chevron-right-16-regular";
import logOut from "@iconify-icons/fluent/arrow-exit-16-regular";
import panelLeft from "@iconify-icons/fluent/panel-left-16-regular";
import panelLeftClose from "@iconify-icons/fluent/panel-left-contract-16-regular";
import moon from "@iconify-icons/fluent/weather-moon-16-regular";
import sun from "@iconify-icons/fluent/weather-sunny-16-regular";
import users from "@iconify-icons/fluent/people-16-regular";
import x from "@iconify-icons/fluent/dismiss-16-regular";
import search from "@iconify-icons/fluent/search-16-regular";
import trash2 from "@iconify-icons/fluent/delete-16-regular";
import userPlus from "@iconify-icons/fluent/person-add-16-regular";
import minus from "@iconify-icons/fluent/subtract-circle-16-regular";
import plus from "@iconify-icons/fluent/add-16-regular";
import login from "@iconify-icons/fluent/arrow-enter-16-regular";
import calendar from "@iconify-icons/fluent/calendar-16-regular";
import history from "@iconify-icons/fluent/history-16-regular";
import layers from "@iconify-icons/fluent/stack-16-regular";
import chevronDown from "@iconify-icons/fluent/chevron-down-16-regular";
import arrowRight from "@iconify-icons/fluent/arrow-right-16-regular";
import shieldWarning from "@iconify-icons/fluent/shield-error-16-regular";
import info from "@iconify-icons/fluent/info-16-regular";
import layoutDashboard from "@iconify-icons/fluent/grid-16-regular";
import layoutDashboardRegular from "@iconify-icons/fluent/grid-20-regular";
import layoutDashboardFilled from "@iconify-icons/fluent/grid-20-filled";
import usersRegular from "@iconify-icons/fluent/people-20-regular";
import usersFilled from "@iconify-icons/fluent/people-20-filled";
import shieldCheckRegular from "@iconify-icons/fluent/shield-checkmark-20-regular";
import shieldCheckFilled from "@iconify-icons/fluent/shield-checkmark-20-filled";
import clipboardListRegular from "@iconify-icons/fluent/clipboard-task-20-regular";
import clipboardListFilled from "@iconify-icons/fluent/clipboard-task-20-filled";

const icons = {
  arrowLeft,
  check,
  copy,
  eye,
  eyeOff,
  keyRound,
  lock,
  shieldCheck,
  smartphone,
  userRound,
  chevronRight,
  logOut,
  panelLeft,
  panelLeftClose,
  moon,
  sun,
  users,
  x,
  search,
  trash2,
  userPlus,
  minus,
  plus,
  login,
  calendar,
  history,
  layers,
  chevronDown,
  arrowRight,
  shieldWarning,
  info,
  layoutDashboard,
};

const navIcons = {
  layoutDashboard: { regular: layoutDashboardRegular, filled: layoutDashboardFilled },
  users: { regular: usersRegular, filled: usersFilled },
  shieldCheck: { regular: shieldCheckRegular, filled: shieldCheckFilled },
  clipboardList: { regular: clipboardListRegular, filled: clipboardListFilled },
};

export function FluentIcon({ name }: { name: keyof typeof icons }) {
  return <Icon className="fluent-icon" icon={icons[name]} width={16} height={16} aria-hidden="true" focusable="false" />;
}

export function FluentNavIcon({ name, selected = false }: { name: keyof typeof navIcons; selected?: boolean }) {
  const variant = selected ? "filled" : "regular";
  return <Icon className="fluent-icon" icon={navIcons[name][variant]} width={20} height={20} aria-hidden="true" focusable="false" />;
}
