import { Icon } from "@iconify/react";
import arrowLeft from "@iconify-icons/solar/arrow-left-bold-duotone";
import check from "@iconify-icons/solar/check-circle-bold-duotone";
import clipboardList from "@iconify-icons/solar/clipboard-list-bold-duotone";
import copy from "@iconify-icons/solar/copy-bold-duotone";
import eye from "@iconify-icons/solar/eye-bold-duotone";
import eyeOff from "@iconify-icons/solar/eye-off-bold-duotone";
import keyRound from "@iconify-icons/solar/key-bold-duotone";
import lock from "@iconify-icons/solar/lock-keyhole-bold-duotone";
import shieldCheck from "@iconify-icons/solar/shield-check-bold-duotone";
import smartphone from "@iconify-icons/solar/smartphone-bold-duotone";
import userRound from "@iconify-icons/solar/user-rounded-bold-duotone";
import chevronRight from "@iconify-icons/solar/alt-arrow-right-bold-duotone";
import logOut from "@iconify-icons/solar/logout-bold-duotone";
import panelLeft from "@iconify-icons/solar/sidebar-open-bold-duotone";
import panelLeftClose from "@iconify-icons/solar/sidebar-close-bold-duotone";
import moon from "@iconify-icons/solar/moon-bold-duotone";
import sun from "@iconify-icons/solar/sun-bold-duotone";
import users from "@iconify-icons/solar/users-group-rounded-bold-duotone";
import layoutDashboard from "@iconify-icons/solar/widget-bold-duotone";
import x from "@iconify-icons/solar/close-circle-bold-duotone";
import search from "@iconify-icons/solar/magnifer-bold-duotone";
import trash2 from "@iconify-icons/solar/trash-bin-trash-bold-duotone";
import userPlus from "@iconify-icons/solar/user-plus-rounded-bold-duotone";
import minus from "@iconify-icons/solar/minus-circle-bold-duotone";
import plus from "@iconify-icons/solar/add-circle-bold-duotone";
import login from "@iconify-icons/solar/login-2-bold-duotone";
import calendar from "@iconify-icons/solar/calendar-bold-duotone";
import history from "@iconify-icons/solar/history-bold-duotone";
import layers from "@iconify-icons/solar/layers-bold-duotone";
import chevronDown from "@iconify-icons/solar/alt-arrow-down-bold-duotone";
import arrowRight from "@iconify-icons/solar/arrow-right-bold-duotone";
import shieldWarning from "@iconify-icons/solar/shield-warning-bold-duotone";

const icons = {
  shieldWarning,
  arrowRight,
  chevronDown,
  layers,
  history,
  calendar,
  login,
  arrowLeft,
  check,
  clipboardList,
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
  layoutDashboard,
  x,
  search,
  trash2,
  userPlus,
  minus,
  plus,
};

export function SolarIcon({ name, size = 18 }: { name: keyof typeof icons; size?: number }) {
  return <Icon icon={icons[name]} width={size} height={size} aria-hidden="true" focusable="false" />;
}
