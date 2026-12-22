export interface Schedule {
  id: string;
  robotId: string;
  name: string;
  daysMask: number;
  timeOfDay: string;
  areaIds: string[];
  cleaningMotors: boolean;
  enabled: boolean;
  lastTriggeredAt: string | null;
  rowVersion: string;
}

export interface CreateScheduleRequest {
  robotId: string;
  name: string;
  daysMask: number;
  timeOfDay: string;
  areaIds: string[];
  cleaningMotors: boolean;
  enabled: boolean;
}

export interface UpdateScheduleRequest {
  name: string;
  daysMask: number;
  timeOfDay: string;
  areaIds: string[];
  cleaningMotors: boolean;
  enabled: boolean;
  rowVersion: string;
}
