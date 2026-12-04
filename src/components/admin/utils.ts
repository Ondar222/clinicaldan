/** Общие форматтеры и небольшие хелперы для админ-панели. */

export function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Приводит дату Archimed (dd.mm.yyyy) или ISO к YYYY-MM-DD. */
export function toIsoDate(value?: string): string | undefined {
  if (!value) return undefined;
  const raw = value.trim();
  const dmy = raw.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return raw.slice(0, 10);
}

export function formatDate(value?: string): string {
  const iso = toIsoDate(value);
  if (!iso) return 'Не указано';
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return value ?? 'Не указано';
  return new Date(year, month - 1, day).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function formatDateShort(value?: string): string {
  const iso = toIsoDate(value);
  if (!iso) return '—';
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return value ?? '—';
  return new Date(year, month - 1, day).toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatTime(value?: string): string {
  return (value ?? '').slice(0, 5) || '—';
}

export function formatDateTime(value?: string): string {
  if (!value) return '—';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return value;
  return dt.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatMoney(value?: number): string {
  return `${Number(value ?? 0).toLocaleString('ru-RU')} ₽`;
}

export function normalizeText(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .trim();
}

export function doctorFullName(doctor?: {
  name?: string;
  name1?: string;
  name2?: string;
}): string {
  if (!doctor) return '';
  return [doctor.name, doctor.name1, doctor.name2]
    .filter(Boolean)
    .join(' ')
    .trim();
}

/**
 * URL фотографии врача. Бэкенд сам приводит фото к пригодному для <img src>
 * виду и кладёт в photo_url (data URL для base64 BMP из Archimed, путь
 * /uploads/... для загруженных). Fallback для старых ответов — парсинг photo.
 */
export function doctorPhotoUrl(doctor?: {
  photo?: string | null;
  photo_url?: string | null;
}): string | null {
  const prepared = (doctor?.photo_url ?? '').trim();
  if (prepared) return prepared;
  const photo = (doctor?.photo ?? '').trim();
  if (!photo || photo.length <= 50) return null;
  if (
    photo.startsWith('http') ||
    photo.startsWith('/') ||
    photo.startsWith('data:')
  ) {
    return photo;
  }
  return `data:image/bmp;base64,${photo}`;
}

/**
 * Сжимает выбранный файл фото в компактный JPEG (data URL): максимум
 * MAX_SIDE px по длинной стороне. Держим размер маленьким, чтобы оверрайд
 * влезал в ограничения бэкенда и не раздувал кэш врачей.
 */
export async function compressImageToDataUrl(
  file: File,
  maxSide = 480,
  quality = 0.78,
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Нужен файл изображения (JPG, PNG или WebP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Не удалось прочитать изображение.'));
      el.src = objectUrl;
    });
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Браузер не поддерживает обработку изображений.');
    ctx.drawImage(image, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface StatusMeta {
  label: string;
  className: string;
}

const STATUS_LABELS: Record<string, string> = {
  active: 'Активен',
  partially_used: 'Частично использован',
  used: 'Использован',
  expired: 'Истёк',
  blocked: 'Заблокирован',
  paid: 'Оплачен',
  success: 'Оплачен',
  succeeded: 'Оплачен',
  pending: 'Ожидает оплаты',
  failed: 'Ошибка оплаты',
};

const STATUS_CLASSES: Record<string, string> = {
  active: 'bg-green-100 text-green-800',
  partially_used: 'bg-amber-100 text-amber-800',
  used: 'bg-gray-100 text-gray-700',
  expired: 'bg-orange-100 text-orange-800',
  blocked: 'bg-red-100 text-red-800',
  paid: 'bg-green-100 text-green-800',
  success: 'bg-green-100 text-green-800',
  succeeded: 'bg-green-100 text-green-800',
  pending: 'bg-amber-100 text-amber-800',
  failed: 'bg-red-100 text-red-800',
};

export function certificateStatusMeta(status: string): StatusMeta {
  return {
    label: STATUS_LABELS[status] ?? status ?? '—',
    className: STATUS_CLASSES[status] ?? 'bg-slate-100 text-slate-700',
  };
}

/** Статус талона Archimed. ID в разных базах отличаются, поэтому
 *  используем имя из API, если оно есть, и мягкий fallback по id. */
export function appointmentStatusMeta(
  statusId?: number,
  statusName?: string,
): StatusMeta {
  const name = (statusName ?? '').toLowerCase();
  if (name.includes('отмен')) return { label: statusName!, className: 'bg-red-100 text-red-800' };
  if (name.includes('заверш') || name.includes('выполн'))
    return { label: statusName!, className: 'bg-gray-100 text-gray-700' };
  if (name.includes('подтвержд')) return { label: statusName!, className: 'bg-green-100 text-green-800' };
  if (name.includes('ожида') || name.includes('нов'))
    return { label: statusName!, className: 'bg-amber-100 text-amber-800' };

  // Кабинетные статусы: 1=Новая, 2=Подтверждена, 3=Отменена,
  // 4=Завершена, 5=Не пришёл.
  const map: Record<number, StatusMeta> = {
    0: { label: 'Не указан', className: 'bg-slate-100 text-slate-700' },
    1: { label: 'Новая', className: 'bg-amber-100 text-amber-800' },
    2: { label: 'Подтверждена', className: 'bg-green-100 text-green-800' },
    3: { label: 'Отменена', className: 'bg-red-100 text-red-800' },
    4: { label: 'Завершена', className: 'bg-gray-100 text-gray-700' },
    5: { label: 'Не пришёл', className: 'bg-red-100 text-red-800' },
  };
  if (statusId != null && map[statusId]) return map[statusId];
  return {
    label: statusName || `Статус #${statusId ?? '—'}`,
    className: 'bg-slate-100 text-slate-700',
  };
}

export function bankStatusMeta(status?: number | string, name?: string): StatusMeta {
  const normalized = typeof status === 'string' ? Number.parseInt(status, 10) : status;
  if (normalized === 2) return { label: name || 'Оплачен', className: 'bg-green-100 text-green-800' };
  if (normalized === 0 || normalized === 1 || normalized === 5)
    return { label: name || 'В обработке', className: 'bg-amber-100 text-amber-800' };
  if (normalized === 3 || normalized === 4 || normalized === 6)
    return { label: name || 'Неуспешно', className: 'bg-red-100 text-red-800' };
  return { label: name || 'Неизвестно', className: 'bg-slate-100 text-slate-700' };
}

export function upsertById<T extends { id: number }>(items: T[], item: T): T[] {
  const index = items.findIndex((current) => current.id === item.id);
  if (index === -1) return [item, ...items];
  const next = [...items];
  next[index] = item;
  return next;
}

export function downloadCsv(filename: string, rows: Array<Array<string | number>>): void {
  if (typeof window === 'undefined') return;
  const escape = (value: string | number) => {
    const text = String(value ?? '');
    return /[",;\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const csv = rows.map((row) => row.map(escape).join(';')).join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
