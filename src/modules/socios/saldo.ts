// Saldo = Debe (facturado) − Haber (cobrado). Positivo: la empresa le debe al socio.
export const textoSaldo = (saldo: number) => (saldo > 0 ? 'Pendiente de cobro por el socio' : saldo < 0 ? 'Cobrado de más (debe el socio)' : 'Saldado')

export const FORMAS_PAGO: Record<string, string> = {
  transferencia: 'Transferencia',
  cheque: 'Cheque',
  efectivo: 'Efectivo',
  endoso: 'Endoso',
  otro: 'Otro',
}
