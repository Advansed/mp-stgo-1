import { describe, expect, it } from 'vitest';
import { buildActMrrEquipments, prepareEquipmentsActDetails } from './actMrrFromWorks';

const EQUIP_ID = '98A63170-F4DC-42E3-8894-AC77BFBE0AF8';
const CONCLUSION = 'потребление газа нет, на отпуске после счётчика установлена пробковая заглушка';

const savedAct = {
  equipments: [
    {
      equip_id: EQUIP_ID,
      model: '',
      number: '',
      seal: '',
      amount: '',
      conclusion: '',
      verify_date: '',
      flow: '',
    },
  ],
  mr1_model: 'сгбм-1, 6',
  mr1_number: '12179382',
  mr1_seal: '51544',
  mr1_verify_date: '2014-12-09T10:21:00',
  mr1_reading: '0',
  mr_conclusion: CONCLUSION,
};

describe('buildActMrrEquipments', () => {
  it('переносит mr1_* в пустую оболочку equipments и сохраняет equip_id', () => {
    const [row] = buildActMrrEquipments(savedAct);

    expect(row).toMatchObject({
      equip_id: EQUIP_ID,
      model: 'сгбм-1, 6',
      number: '12179382',
      seal: '51544',
      verify_date: '2014-12-09',
      amount: '0',
      conclusion: CONCLUSION,
    });
  });

  it('не затирает уже заполненную строку старыми mr1_*', () => {
    const filled = {
      equip_id: EQUIP_ID,
      model: 'Новая марка',
      number: '42',
      seal: '99',
      amount: '0',
      conclusion: 'своё заключение',
      verify_date: '2020-01-15',
      flow: 'прямой',
    };

    const [row] = buildActMrrEquipments({
      ...savedAct,
      mr1_reading: '99',
      mr1_flow: 'обратный',
      equipments: [filled],
    });

    expect(row).toMatchObject(filled);
  });

  it('добавляет приборы, которых нет в массиве', () => {
    const rows = buildActMrrEquipments({
      ...savedAct,
      mr2_model: 'BK-G4',
      mr2_number: '55',
    });

    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ model: 'BK-G4', number: '55' });
  });

  it('в уже собранном черновике заменяет id строки работы на equip_id', () => {
    const [row] = buildActMrrEquipments(
      {
        equipments: [
          {
            equip_id: 'WORK-ROW',
            model: 'СГБМ-4',
            number: '',
            seal: '',
            amount: '',
            conclusion: '',
            verify_date: '',
            flow: '',
          },
        ],
      },
      { works: [{ id: 'WORK-ROW', equip_id: EQUIP_ID, equipment: 'СГБМ-4' }] }
    );

    expect(row.equip_id).toBe(EQUIP_ID);
  });

  it('для акта пломбирования подставляет equip_id работы в старые поля meter_*', () => {
    const [row] = buildActMrrEquipments(
      { meter_model: 'СГБМ-4', meter_number: '1', seal_number: '2' },
      { works: [{ id: 'WORK-ROW', equip_id: EQUIP_ID, equipment: 'СГБМ-4' }] }
    );

    expect(row.equip_id).toBe(EQUIP_ID);
    expect(row.model).toBe('СГБМ-4');
    expect(row.number).toBe('1');
    expect(row.seal).toBe('2');
  });

  it('берёт equip_id работы, а не id строки', () => {
    const [row] = buildActMrrEquipments({}, { works: [{ id: 'WORK-ROW', equip_id: EQUIP_ID, equipment: 'СГБМ-4' }] });

    expect(row.equip_id).toBe(EQUIP_ID);
    expect(row.equip_id).not.toBe('WORK-ROW');
    expect(row.model).toBe('СГБМ-4');
  });

  it('добирает пустые поля счётчика по equip_id', () => {
    const [row] = buildActMrrEquipments(
      {
        equipments: [
          {
            equip_id: EQUIP_ID,
            model: '',
            number: '',
            seal: '',
            amount: '',
            conclusion: '',
            verify_date: '',
            flow: '',
          },
        ],
      },
      undefined,
      {
        counters: [
          { id: 'OTHER', tip: 'Чужой', number: '9', flow: 'чужой' },
          { id: EQUIP_ID, tip: 'СГБМ', number: '1', seal: '2', flow: 'прямой', predIndice: '10', poverka_date: '2020-05-01' },
        ],
      }
    );

    expect(row).toMatchObject({
      equip_id: EQUIP_ID,
      model: 'СГБМ',
      number: '1',
      seal: '2',
      amount: '10',
      flow: 'прямой',
      verify_date: '2020-05-01',
    });
  });
});

describe('prepareEquipmentsActDetails', () => {
  it('кладёт показания в equipments и очищает старые поля', () => {
    const details = prepareEquipmentsActDetails(savedAct, {
      owner_name: 'Осадчая Юлия Петровна',
      equipments: savedAct.equipments,
    });

    expect(details.equipments).toEqual([
      expect.objectContaining({
        equip_id: EQUIP_ID,
        model: 'сгбм-1, 6',
        number: '12179382',
        seal: '51544',
        amount: '0',
        verify_date: '2014-12-09',
        conclusion: CONCLUSION,
      }),
    ]);
    expect(details).not.toHaveProperty('mr1_model');
    expect(details).not.toHaveProperty('mr1_reading');
    expect(details).not.toHaveProperty('mr_conclusion');
    expect(details.owner_name).toBe('Осадчая Юлия Петровна');
  });
});
