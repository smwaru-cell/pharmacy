export type TradeType = 'Pharmacist' | 'Dispenser' | 'Student';
export type GenderType = 'Male' | 'Female';
export type StationCategory = 'Normal' | 'Difficult' | 'Course' | 'Overseas';
export type CapacityType = 'Staff' | 'In-Charge';
export type MaritalStatusType = 'Married' | 'Single';

export interface ChildEntry {
  name: string;
  dob: string;
}

export interface StationHistoryEntry {
  id: string;
  stationName: string;
  category: StationCategory;
  capacity: CapacityType;
  fromDate: string;
  toDate: string;
  remarks?: string;
}

export interface Establishment {
  id: string;
  name: string;
  category: StationCategory;
  location?: string;
  cadreP: number;
  cadreD: number;
  remarks?: string;
}

export interface Member {
  armyNo: string;
  rank: string;
  name: string;
  trade: TradeType;
  gender: GenderType;
  phone?: string;
  enlistDate?: string;
  unitId: string;
  postDate: string;
  district?: string;
  permAddress?: string;
  tempAddress?: string;
  nearestCity?: string;
  nearestUnitId?: string;
  maritalStatus?: MaritalStatusType;
  spouseOccupation?: string;
  isSpouseInSystem?: boolean;
  spouseArmyNo?: string;
  husbandCoversWife?: boolean;
  hasChildUnder3?: boolean;
  childDob?: string;
  children?: ChildEntry[];
  maternityLeaveStart?: string;
  maternityLeaveEnd?: string;
  password?: string;
  verified: boolean;
  stationHistory: StationHistoryEntry[];
}

export interface TransferRequest {
  id: string;
  armyNo: string;
  pref1: string;
  pref2: string;
  pref3: string;
  reason: string;
  remarks?: string;
  submittedDate?: string;
  icRecommended: 'Pending' | 'Recommended' | 'Not Recommended';
  icRemarks?: string;
  boardStatus: 'Pending' | 'Approved' | 'Rejected' | 'Deferred';
  allocatedUnitId?: string;
  boardRemarks?: string;
}

export interface RankCadreMap {
  Pharmacist: Record<string, number>;
  Dispenser: Record<string, number>;
}

export interface SystemDatabase {
  isPublished: boolean;
  adminPassword: string;
  adminPassUpdatedAt: number;
  rankCadre: RankCadreMap;
  establishments: Establishment[];
  members: Member[];
  requests: TransferRequest[];
}

export type UserSession =
  | { type: 'admin'; username: string }
  | { type: 'guest'; username: string }
  | { type: 'member'; armyNo: string };

export interface DurationInfo {
  years: number;
  months: number;
  totalMonths: number;
  text: string;
}

export interface RetirementInfo {
  hasDate: boolean;
  yearsRequired: number;
  retireDate: Date | null;
  retireDateStr: string;
  retireYear: number | null;
  pensionLeaveStart: Date | null;
  pensionLeaveStartStr: string;
}

export interface FullServiceRecord {
  diffMonths: number;
  normMonths: number;
  totalMonths: number;
  diffText: string;
  normText: string;
  totalText: string;
  diffStationsCount: number;
  normStationsCount: number;
  totalStationsCount: number;
  hasStaffDifficult: boolean;
  hasInChargeDifficult: boolean;
  coveredBySpouse: boolean;
  stageStatus: 'covered' | 'both' | 'staff_only' | 'ic_only' | 'none';
}

export interface CoupleProximity {
  isCouple: boolean;
  spouse?: Member;
  isMemberAtNearest?: boolean;
  isSpouseAtNearest?: boolean;
  eitherAtNearest?: boolean;
  coupleNearStationName?: string;
}
