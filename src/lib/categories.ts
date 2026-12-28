import data from "@/data/categories.json";

export type Child = { id: string; name: string; te: string; aka: string[] };
export type Parent = { id: string; name: string; te: string; children: Child[] };

export const PARENTS = data.parents as Parent[];
export const CHILDREN: Child[] = PARENTS.flatMap((p) => p.children);
export const childById = (id: string) => CHILDREN.find((c) => c.id === id);
export const parentById = (id: string) => PARENTS.find((p) => p.id === id);
export const parentOfChild = (id: string) => PARENTS.find((p) => p.children.some((c) => c.id === id));
