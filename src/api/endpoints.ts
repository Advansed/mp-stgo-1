// src/api/endpoints.ts

export const API_METHODS = {
  LOGIN:            'login',
  INVOICES:         'mp_invoices',
  SET_INV:          'mp_set_inv',
  SET_INVOICE:      'set_invoice',
  WORKERS:          'workers',
  WORK_TYPES:       'get_work_types',
  
  // Варианты для обновления адреса (используем в Fallback)
  UPDATE_ADDRESS_V1: 'upd_inv_address',    // Старый (дает ошибку)
  UPDATE_ADDRESS_V2: 'set_inv_address',    // Вероятный новый
  UPDATE_ADDRESS_V3: 'mp_set_inv_address', // Еще вариант
  
  // Лицевые (LICS)
  GET_LICS:         'get_lics',
  GET_LIC:          'get_lic',
  ADD_LIC:          'add_lic',
  DELETE_LIC:       'del_lic',
  
  // Акты (ACTS)
  GET_ACTS:         'mp_get_acts',
  GET_ACT:          'mp_get_act',
  SET_ACT:          'mp_set_act',
  GET_PDF:          'mp_get_pdf',

  // Геолокация
  SET_LOCATION:     'mp_set_location',

  SBP:              'mp_sbp',
  SBP_STATUS:       'mp_sbp_status',
  EVOTOR:           'mp_evotor',
  EVOTOR_STATUS:    'mp_evotor_status',
  EVOTOR_DEVICE:    'mp_evotor_device',

  // Смена
  OPEN_SESSION:     'open_session',
  GET_SESSION:      'get_session',
  CLOSE_SESSION:    'close_session',
};

export const VESTA_METHODS = {
  SETTLEMENTS: 'getSettlements',
  STREETS: 'getStreets',
  HOUSES: 'getHouses',
} as const;