declare module "opening_hours" {
  export default class OpeningHours {
    constructor(value: string, nominatim?: unknown, mode?: number);
    getState(date?: Date): boolean;
    getNextChange(date?: Date): Date | undefined;
    getUnknown(date?: Date): boolean;
  }
}
