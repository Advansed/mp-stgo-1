import { post } from './http';

export interface PriceWork {
  id: string;
  name: string;
  price: number;
}

export async function getWorks(token: string): Promise<PriceWork[]> {
  const res = await post('get_works', { token });
  let raw: unknown = res?.data;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = [];
    }
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && Array.isArray((raw as { data?: unknown }).data)) {
    raw = (raw as { data: unknown }).data;
  }
  const list = Array.isArray(raw) ? raw : [];
  return list
    .map((item: any) => ({
      id: String(item?.id ?? ''),
      name: String(item?.name ?? ''),
      price: Number(item?.price ?? item?.tarif ?? 0) || 0,
    }))
    .filter((item) => item.id && item.name);
}

export interface WorkKind {
  id: string;
  name: string;
}

export async function getWorkTypes(token: string): Promise<WorkKind[]> {
  const res = await post('get_work_types', { token });
  let raw: unknown = res?.data;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = [];
    }
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && Array.isArray((raw as { data?: unknown }).data)) {
    raw = (raw as { data: unknown }).data;
  }
  const list = Array.isArray(raw) ? raw : [];
  return list
    .map((item: any) => ({
      id: String(item?.id ?? item?.work_type_id ?? ''),
      name: String(item?.name ?? item?.work_type ?? item?.title ?? ''),
    }))
    .filter((item) => item.id && item.name);
}
