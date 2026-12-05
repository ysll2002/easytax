// The plain year-end questions, each mapped onto one HMRC "create or amend"
// call. Labels are everyday words; `path` is where the answer goes in HMRC's
// request body (and where it is read back from HMRC's retrieve answer).

export type Field = {
  path: string;
  label: string;
  hint?: string;
  kind: 'money' | 'int' | 'date' | 'bool' | 'presence' | 'text' | 'country' | 'select' | 'refs' | 'property';
  options?: [string, string][];
  required?: boolean;
  /** Only asked when this other (yes/no) field is ticked. */
  showIf?: string;
  /** A yes/no HMRC requires: unticked is sent as false. */
  always?: boolean;
  negative?: boolean;
  placeholder?: string;
};

export type Topic = {
  key: string;
  title: string;
  intro?: string;
  get: string;
  put: string;
  del?: string;
  getQuery?: Record<string, string>;
  /** Per business: which kind of business, from HMRC's list of businesses. */
  business?: 'uk-property' | 'foreign-property' | 'any';
  noBusiness?: string;
  fields?: Field[];
  list?: { path: string; item: string; add: string; fields: Field[] };
  /** Objects only sent when they hold an amount. */
  groups?: string[];
  /** HMRC only takes it once the tax year has ended. */
  needsYearEnd?: boolean;
};

const propertyAllowances = (prefix: string, uk: boolean): Field[] => [
  { path: `${prefix}allowances.propertyIncomeAllowance`, kind: 'money', label: 'Property allowance', hint: 'Up to £1,000, instead of claiming your actual costs.' },
  { path: `${prefix}allowances.costOfReplacingDomesticItems`, kind: 'money', label: 'Replacing furniture, appliances or kitchenware', hint: 'Like-for-like replacements in a furnished let.' },
  { path: `${prefix}allowances.annualInvestmentAllowance`, kind: 'money', label: 'Equipment bought for the letting', hint: 'Annual Investment Allowance, for example tools or a van. Not furniture in a home you let.' },
  { path: `${prefix}allowances.zeroEmissionsCarAllowance`, kind: 'money', label: 'New electric car for the letting' },
  { path: `${prefix}allowances.otherCapitalAllowance`, kind: 'money', label: 'Other capital allowances' },
  { path: `${prefix}adjustments.privateUseAdjustment`, kind: 'money', label: 'Private use', hint: 'The part of costs you claimed that was for personal use.' },
  { path: `${prefix}adjustments.balancingCharge`, kind: 'money', label: 'Balancing charge', hint: 'When you sold or stopped using something you had claimed allowances on.' },
  ...(uk ? [
    { path: `${prefix}adjustments.nonResidentLandlord`, kind: 'bool', always: true, label: 'I lived outside the UK during this tax year (non-resident landlord)' },
    { path: `${prefix}adjustments.rentARoom`, kind: 'presence', label: 'I let a furnished room in my own home (Rent a Room scheme)' },
    { path: `${prefix}adjustments.rentARoom.jointlyLet`, kind: 'bool', always: true, showIf: `${prefix}adjustments.rentARoom`, label: 'Someone else also got income from letting it' },
  ] as Field[] : []),
];

export const UK_PROPERTY: Topic = {
  key: 'uk-property', title: 'Rent from property in the UK',
  intro: 'Your rent and costs come from your quarterly updates. Here you only add the yearly allowances and adjustments, if any.',
  get: 'property-business-get-retrieve-a-uk-property-business-annual-submission',
  put: 'property-business-put-create-and-amend-a-uk-property-business-annual-submission',
  del: 'property-business-delete-delete-a-property-annual-submission',
  business: 'uk-property', noBusiness: 'HMRC has no UK property business for you. If you let property in the UK, ask HMRC to add one before you send quarterly updates.',
  fields: propertyAllowances('ukProperty.', true),
};

export const FOREIGN_PROPERTY = (byProperty: boolean): Topic => ({
  key: 'foreign-property', title: 'Rent from property outside the UK',
  intro: 'Your rent and costs come from your quarterly updates. Here you only add the yearly allowances and adjustments for each property, if any.',
  get: 'property-business-get-retrieve-a-foreign-property-annual-submission',
  put: 'property-business-put-create-and-amend-a-foreign-property-annual-submission',
  del: 'property-business-delete-delete-a-property-annual-submission',
  business: 'foreign-property', noBusiness: 'HMRC has no foreign property business for you. If you let property abroad, ask HMRC to add one before you send quarterly updates.',
  list: {
    path: 'foreignProperty', item: byProperty ? 'Property' : 'Country', add: byProperty ? 'Add another property' : 'Add another country',
    fields: [
      byProperty
        ? { path: 'propertyId', kind: 'property', label: 'Property', required: true }
        : { path: 'countryCode', kind: 'country', label: 'Country', required: true },
      ...propertyAllowances('', false),
    ],
  },
});

export const EXPENSES: Topic = {
  key: 'expenses', title: 'Work expenses your employer did not pay back',
  intro: 'Costs you paid yourself to do your job. Leave out anything your employer paid back.',
  get: 'individuals-expenses-get-retrieve-employment-expenses', getQuery: { source: 'latest' },
  put: 'individuals-expenses-put-create-and-amend-employment-expenses',
  del: 'individuals-expenses-delete-delete-employment-expenses',
  needsYearEnd: true,
  fields: [
    { path: 'expenses.businessTravelCosts', kind: 'money', label: 'Travel for work', hint: 'Not your normal commute.' },
    { path: 'expenses.mileageAllowanceRelief', kind: 'money', label: 'Mileage your employer paid less than 45p a mile for', hint: 'The difference between 45p (25p after 10,000 miles) and what you were paid.' },
    { path: 'expenses.vehicleExpenses', kind: 'money', label: 'Costs of a work vehicle', hint: 'Only if you don’t use the mileage rate above.' },
    { path: 'expenses.hotelAndMealExpenses', kind: 'money', label: 'Hotels and meals on work trips' },
    { path: 'expenses.jobExpenses', kind: 'money', label: 'Uniform, work clothes and tools (actual cost)' },
    { path: 'expenses.flatRateJobExpenses', kind: 'money', label: 'Uniform, work clothes and tools (flat rate)', hint: 'The fixed amount for your job instead of the actual cost.' },
    { path: 'expenses.professionalSubscriptions', kind: 'money', label: 'Professional fees and subscriptions', hint: 'Only HMRC-approved bodies you need for your job.' },
    { path: 'expenses.otherAndCapitalAllowances', kind: 'money', label: 'Other costs, and equipment you bought for work' },
  ],
};

export const OTHER_EXPENSES: Topic = {
  key: 'other-expenses', title: 'Trade union death benefits or patent royalties you paid',
  get: 'individuals-expenses-get-retrieve-other-expenses',
  put: 'individuals-expenses-put-create-and-amend-other-expenses',
  del: 'individuals-expenses-delete-delete-other-expenses',
  groups: ['paymentsToTradeUnionsForDeathBenefits', 'patentRoyaltiesPayments'],
  fields: [
    { path: 'paymentsToTradeUnionsForDeathBenefits.expenseAmount', kind: 'money', label: 'Paid to a trade union or friendly society for death benefits' },
    { path: 'patentRoyaltiesPayments.expenseAmount', kind: 'money', label: 'Patent royalties you paid' },
  ],
};

export const FOREIGN_PENSIONS: Topic = {
  key: 'pensions', title: 'A pension from abroad',
  intro: 'UK pensions paid through PAYE show under your jobs, and the State Pension under state benefits. Add pensions paid from another country here.',
  get: 'individuals-pensions-income-get-retrieve-pensions-income',
  put: 'individuals-pensions-income-put-create-and-amend-pensions-income',
  del: 'individuals-pensions-income-delete-delete-pensions-income',
  list: {
    path: 'foreignPensions', item: 'Pension', add: 'Add another pension',
    fields: [
      { path: 'countryCode', kind: 'country', label: 'Country it is paid from', required: true },
      { path: 'amountBeforeTax', kind: 'money', label: 'Amount before tax' },
      { path: 'taxTakenOff', kind: 'money', label: 'Foreign tax taken off' },
      { path: 'taxableAmount', kind: 'money', label: 'Amount taxable in the UK', required: true, hint: 'Usually the amount before tax. Check any tax treaty with that country.' },
      { path: 'foreignTaxCreditRelief', kind: 'bool', always: true, label: 'Claim Foreign Tax Credit Relief for the tax taken off' },
    ],
  },
};

export const CHILD_BENEFIT: Topic = {
  key: 'hicbc', title: 'Child Benefit when your income was over £60,000',
  intro: 'The High Income Child Benefit Charge. It applies if you or your partner had income over £60,000 (over £50,000 before 2024-25) and one of you got Child Benefit. Only the partner with the higher income pays it.',
  get: 'individuals-charges-get-retrieve-high-income-child-benefit-charge-submission',
  put: 'individuals-charges-put-create-or-amend-high-income-child-benefit-charge-submission',
  del: 'individuals-charges-delete-delete-high-income-child-benefit-charge-submission',
  fields: [
    { path: 'amountOfChildBenefitReceived', kind: 'money', label: 'Child Benefit received in the year', required: true },
    { path: 'numberOfChildren', kind: 'int', label: 'Number of children', required: true },
    { path: 'dateCeased', kind: 'date', label: 'Date the Child Benefit stopped', hint: 'Only if it stopped during the year.' },
  ],
};

export const WINTER_FUEL: Topic = {
  key: 'winter-fuel', title: 'Winter Fuel Payment when your income was over £35,000',
  intro: 'HMRC takes the Winter Fuel Payment back from people with income over £35,000.',
  needsYearEnd: true,
  get: 'individuals-charges-get-retrieve-winter-fuel-payment', getQuery: { source: 'latest' },
  put: 'individuals-charges-put-create-or-amend-winter-fuel-payment',
  del: 'individuals-charges-delete-delete-winter-fuel-payment',
  fields: [{ path: 'winterFuelPayment', kind: 'money', label: 'Winter Fuel Payment you received', required: true, hint: 'The amount on your payment letter. Enter 0 if you didn\u2019t get one.' }],
};

export const PENSION_CHARGES: Topic = {
  key: 'pension-charges', title: 'Pension savings over your annual allowance',
  intro: 'If you (and your employer) paid more into pensions than your annual allowance, tax is due on the extra. Your pension scheme’s statement shows these figures.',
  get: 'individuals-charges-get-retrieve-pension-charges',
  put: 'individuals-charges-put-create-and-amend-pension-charges',
  del: 'individuals-charges-delete-delete-pension-charges',
  groups: ['pensionContributions'],
  fields: [
    { path: 'pensionContributions.inExcessOfTheAnnualAllowance', kind: 'money', label: 'Amount over your annual allowance', required: true },
    { path: 'pensionContributions.annualAllowanceTaxPaid', kind: 'money', label: 'Tax your pension scheme paid on it', hint: 'Under “scheme pays”. Enter 0 if none.', required: true },
    { path: 'pensionContributions.pensionSchemeTaxReference', kind: 'refs', label: 'Pension Scheme Tax Reference (PSTR)', placeholder: '00123456RA', hint: 'On the scheme’s statement. Separate several with commas.', required: true },
    { path: 'pensionContributions.isAnnualAllowanceReduced', kind: 'bool', always: true, label: 'My annual allowance was lower than the standard amount' },
    { path: 'pensionContributions.taperedAnnualAllowance', kind: 'bool', always: true, showIf: 'pensionContributions.isAnnualAllowanceReduced', label: 'Because of my high income (tapered annual allowance)' },
    { path: 'pensionContributions.moneyPurchasedAllowance', kind: 'bool', always: true, showIf: 'pensionContributions.isAnnualAllowanceReduced', label: 'Because I had started taking money from a pension (money purchase annual allowance)' },
  ],
};

export const LOSSES: Topic = {
  key: 'losses', title: 'Business losses',
  intro: 'If your business made a loss, choose how to use it. If you have losses from earlier years, say how much to use against this year’s profit.',
  get: 'individual-losses-get-retrieve-losses-and-claims',
  put: 'individual-losses-put-create-or-amend-losses-and-claims',
  del: 'individual-losses-delete-delete-losses-and-claims',
  business: 'any', noBusiness: 'HMRC has no business for you.',
  needsYearEnd: true,
  fields: [
    { path: 'losses.broughtForwardLosses', kind: 'money', label: 'Losses from earlier years to use against this year’s profit' },
    { path: 'claims.carrySideways.currentYearGeneralIncome', kind: 'money', label: 'This year’s loss set against your other income this year' },
    { path: 'claims.carryBack.previousYearGeneralIncome', kind: 'money', label: 'This year’s loss set against last year’s income' },
    { path: 'claims.carryForward.currentYearLosses', kind: 'money', label: 'This year’s loss to keep for future profits' },
    { path: 'claims.carryForward.previousYearsLosses', kind: 'money', label: 'Earlier losses still to keep for future profits' },
    { path: 'claims.carryBack.earlyYearLosses', kind: 'money', label: 'Loss in your first 4 years of trading, set against income of the 3 years before' },
    { path: 'claims.carryBack.terminalLosses', kind: 'money', label: 'Loss in your last 12 months of trading, set against profits of the 3 years before' },
    { path: 'claims.preferenceOrder.applyFirst', kind: 'select', label: 'If you set a loss against this year and last year, use it first for',
      options: [['carry-sideways', 'This year'], ['carry-back', 'Last year']] },
  ],
};

export const LIABILITY: Topic = {
  key: 'liability', title: 'A later loss carried back to this year',
  intro: 'If you carried back a loss from the next tax year to this one, enter how much it lowers this year’s tax. Send this before the final declaration.',
  get: 'individuals-tax-liability-adjustments-get-retrieve-tax-liability-adjustments',
  put: 'individuals-tax-liability-adjustments-put-create-or-amend-tax-liability-adjustments',
  del: 'individuals-tax-liability-adjustments-delete-delete-tax-liability-adjustments',
  needsYearEnd: true,
  fields: [
    { path: 'carryBackLossesDecrease.incomeTax', kind: 'money', label: 'Lower Income Tax' },
    { path: 'carryBackLossesDecrease.class4', kind: 'money', label: 'Lower Class 4 National Insurance' },
    { path: 'carryBackLossesDecrease.capitalGainsTax', kind: 'money', label: 'Lower Capital Gains Tax' },
  ],
};
