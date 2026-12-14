import { hasPermission, isRole, permissions, rolePermissions, roles, type Permission, type Role } from "./permissions";

export { hasPermission, isRole, permissions, rolePermissions, roles };
export type { Permission, Role };

export const sectionKeys=["overview","employees","positions","tmc","locations","documents","tasks","incidents","learning","vision","team","audit","billing"] as const;
export type SectionKey=typeof sectionKeys[number];

export const sectionLabels:Record<SectionKey,string>={
  overview:"Сегодня",employees:"Работники",positions:"Должности",tmc:"Имущество и СИЗ",
  locations:"Объекты",documents:"Документы",tasks:"Задачи",incidents:"События",learning:"Обучение",vision:"Safety Vision",
  team:"Доступ",audit:"Журнал действий",billing:"Тариф и оплата"
};

export const rolePermissionPresets:Record<string,SectionKey[]>={
  owner:[...sectionKeys],
  hse:["overview","employees","positions","tmc","locations","documents","tasks","incidents","learning","vision"],
  hr:["overview","employees","documents","learning"],
  manager:["overview","employees","tasks","learning","vision"],
  member:["overview","tasks","learning"],
  viewer:["overview","employees","tmc","documents","tasks"],
};

export function normalizePermissions(role:string,value:unknown):SectionKey[]{
  if(role==="owner")return [...sectionKeys];
  if(!Array.isArray(value))return rolePermissionPresets[role]||rolePermissionPresets.viewer;
  const valid=value.filter((item):item is SectionKey=>sectionKeys.includes(item as SectionKey));
  return valid.includes("overview")?valid:["overview",...valid];
}
