export type Status = 'PENDING' | 'AUTHORIZED' | 'SHIPPED' | 'RECEIVED' | 'REJECTED' | 'CANCELLED';
export type Action = 'authorize' | 'reject' | 'ship' | 'receive' | 'cancel';
export type Item = {
  id: string;
  materialId: string;
  code: string;
  name: string;
  unit: string;
  quantity: number;
  approvedQuantity?: number | null;
};
export type Order = {
  id: string;
  number: number;
  status: Status;
  purpose: string;
  createdAt: string;
  department: { id: string; name: string };
  requester: { id: string; name: string };
  requesterName?: string;
  items: Item[];
  events: { id: string; status: Status; note: string; createdAt: string; user: { name: string } }[];
};
export type Material = { id: string; code: string; name: string; unit: string; quantity: number };
export type Options = {
  departments: { id: string; name: string }[];
  canManage: boolean;
  actorDepartmentId?: string | null;
};
export type List = { rows: Order[]; total: number; counts: Partial<Record<Status, number>> };
