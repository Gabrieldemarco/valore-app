import { useEffect } from "react";
import PhoneInput, {
  getCountryCallingCode,
  parsePhoneNumber,
  type Country,
} from "react-phone-number-input";
import phoneFlags from "react-phone-number-input/flags";
import englishPhoneLabels from "react-phone-number-input/locale/en";
import spanishPhoneLabels from "react-phone-number-input/locale/es";
import portuguesePhoneLabels from "react-phone-number-input/locale/pt";
import "react-phone-number-input/style.css";
import { useTranslation } from "react-i18next";

const timezoneCountries: Array<{ matches: RegExp; country: Country }> = [
  { matches: /^America\/Montevideo$/, country: "UY" },
  { matches: /^America\/Argentina\//, country: "AR" },
  { matches: /^America\/(Araguaina|Bahia|Belem|Boa_Vista|Campo_Grande|Cuiaba|Eirunepe|Fortaleza|Maceio|Manaus|Noronha|Porto_Velho|Recife|Rio_Branco|Santarem|Sao_Paulo)$/, country: "BR" },
  { matches: /^(America\/Santiago|Pacific\/Easter)$/, country: "CL" },
  { matches: /^America\/Asuncion$/, country: "PY" },
  { matches: /^America\/La_Paz$/, country: "BO" },
  { matches: /^America\/Bogota$/, country: "CO" },
  { matches: /^America\/Guayaquil$/, country: "EC" },
  { matches: /^America\/Lima$/, country: "PE" },
  { matches: /^America\/Caracas$/, country: "VE" },
  { matches: /^America\/(Cancun|Chihuahua|Ciudad_Juarez|Matamoros|Mazatlan|Merida|Mexico_City|Monterrey|Ojinaga|Tijuana)$/, country: "MX" },
  { matches: /^America\/Costa_Rica$/, country: "CR" },
  { matches: /^America\/Panama$/, country: "PA" },
  { matches: /^America\/Guatemala$/, country: "GT" },
  { matches: /^America\/Tegucigalpa$/, country: "HN" },
  { matches: /^America\/El_Salvador$/, country: "SV" },
  { matches: /^America\/Managua$/, country: "NI" },
  { matches: /^America\/Havana$/, country: "CU" },
  { matches: /^America\/Santo_Domingo$/, country: "DO" },
  { matches: /^America\/(Adak|Anchorage|Boise|Chicago|Denver|Detroit|Indiana\/.*|Juneau|Kentucky\/.*|Los_Angeles|Menominee|Metlakatla|New_York|Nome|North_Dakota\/.*|Phoenix|Sitka|Yakutat)$/, country: "US" },
  { matches: /^America\/(Atikokan|Blanc-Sablon|Cambridge_Bay|Creston|Dawson|Dawson_Creek|Edmonton|Fort_Nelson|Glace_Bay|Goose_Bay|Halifax|Iqaluit|Moncton|Montreal|Nipigon|Pangnirtung|Rainy_River|Rankin_Inlet|Regina|Resolute|St_Johns|Thunder_Bay|Toronto|Vancouver|Whitehorse|Winnipeg|Yellowknife)$/, country: "CA" },
  { matches: /^Europe\/(Madrid|Ceuta|Canary)$/, country: "ES" },
  { matches: /^Europe\/(Lisbon|Madeira)$/, country: "PT" },
  { matches: /^Europe\/London$/, country: "GB" },
  { matches: /^Europe\/Paris$/, country: "FR" },
  { matches: /^Europe\/Berlin$/, country: "DE" },
  { matches: /^Europe\/Rome$/, country: "IT" },
];

function getCountryFromPhone(phone?: string | null): Country | undefined {
  if (!phone?.trim().startsWith("+")) return undefined;
  try {
    return parsePhoneNumber(phone)?.country;
  } catch {
    return undefined;
  }
}

function normalizeStoredPhone(phone: string, country: Country): string | undefined {
  const trimmed = phone.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("+")) return trimmed.replace(/[^\d+]/g, "");
  const digits = trimmed.replace(/\D/g, "");
  const parsePossiblePhone = (value: string, defaultCountry?: Country) => {
    try {
      const parsed = parsePhoneNumber(value, defaultCountry);
      return parsed?.isPossible() ? parsed.number : undefined;
    } catch {
      return undefined;
    }
  };
  if (trimmed.startsWith("00")) {
    return parsePossiblePhone(`+${digits.slice(2)}`);
  }
  return parsePossiblePhone(trimmed, country)
    || (digits.startsWith(getCountryCallingCode(country))
      ? parsePossiblePhone(`+${digits}`)
      : undefined);
}

function getEstablishmentCountry(
  businessPhone?: string | null,
  timezone?: string | null,
): Country {
  return getCountryFromPhone(businessPhone)
    || timezoneCountries.find(({ matches }) => matches.test(timezone || ""))?.country
    || "UY";
}

interface CouponDiscount {
  valid: boolean;
  discount_amount?: number;
  final_price?: number;
  error?: string;
}

interface BookingFormFieldsProps {
  clientName: string;
  onSetClientName: (val: string) => void;
  clientPhone: string;
  onSetClientPhone: (val: string) => void;
  businessPhone?: string | null;
  tenantTimezone?: string | null;
  clientEmail: string;
  onSetClientEmail: (val: string) => void;
  clientNotes: string;
  onSetClientNotes: (val: string) => void;
  couponCode: string;
  onSetCouponCode: (val: string) => void;
  couponDiscount: CouponDiscount | null;
  onSetCouponDiscount: (val: CouponDiscount | null) => void;
  couponLoading: boolean;
  couponError: string;
  validateCoupon: () => void;
  recurringEnabled: boolean;
  onSetRecurringEnabled: (val: boolean) => void;
  recurringFrequency: string;
  onSetRecurringFrequency: (val: string) => void;
  recurringCount: number;
  onSetRecurringCount: (val: number) => void;
}

const BookingFormFields = ({
  clientName,
  onSetClientName,
  clientPhone,
  onSetClientPhone,
  businessPhone,
  tenantTimezone,
  clientEmail,
  onSetClientEmail,
  clientNotes,
  onSetClientNotes,
  couponCode,
  onSetCouponCode,
  couponDiscount,
  onSetCouponDiscount,
  couponLoading,
  couponError,
  validateCoupon,
  recurringEnabled,
  onSetRecurringEnabled,
  recurringFrequency,
  onSetRecurringFrequency,
  recurringCount,
  onSetRecurringCount,
}: BookingFormFieldsProps) => {
  const { t, i18n } = useTranslation();
  const defaultCountry = getCountryFromPhone(clientPhone)
    || getEstablishmentCountry(businessPhone, tenantTimezone);
  const normalizedClientPhone = normalizeStoredPhone(clientPhone, defaultCountry);
  const phoneLabels = i18n.resolvedLanguage?.startsWith("pt")
    ? portuguesePhoneLabels
    : i18n.resolvedLanguage?.startsWith("en")
      ? englishPhoneLabels
      : spanishPhoneLabels;

  useEffect(() => {
    if (normalizedClientPhone && normalizedClientPhone !== clientPhone) {
      onSetClientPhone(normalizedClientPhone);
    }
  }, [clientPhone, normalizedClientPhone, onSetClientPhone]);

  return (
    <>
      <div className="form-group">
        <label htmlFor="clientName">
          {t('booking.nameLabel')} *
        </label>
        <input
          id="clientName"
          type="text"
          value={clientName}
          onChange={(e) => onSetClientName(e.target.value)}
          required
          className="form-input"
          placeholder={t('booking.namePlaceholder')}
        />
      </div>

      <div className="form-group">
        <label htmlFor="clientPhone">
          {t('booking.phoneLabel')} *
        </label>
        <PhoneInput
          className="phone-field"
          defaultCountry={defaultCountry}
          international
          countryCallingCodeEditable={false}
          flags={phoneFlags}
          labels={phoneLabels}
          value={normalizedClientPhone || clientPhone || undefined}
          onChange={(value) => onSetClientPhone(value || "")}
          numberInputProps={{
            id: "clientPhone",
            required: true,
            autoComplete: "tel",
            placeholder: t('booking.phonePlaceholder'),
            className: "form-input phone-input",
          }}
        />
      </div>

      <div className="form-group">
        <label htmlFor="clientEmail">
          {t('booking.emailLabel')} *
        </label>
        <input
          id="clientEmail"
          type="email"
          value={clientEmail}
          onChange={(e) => onSetClientEmail(e.target.value)}
          required
          autoComplete="email"
          className="form-input"
        />
      </div>

      <div className="form-group">
        <label htmlFor="clientNotes">
          {t('booking.notesLabel')}
        </label>
        <textarea
          id="clientNotes"
          value={clientNotes}
          onChange={(e) => onSetClientNotes(e.target.value)}
          rows={3}
          className="form-textarea"
        />
      </div>

      <div className="form-group coupon-group">
        <label htmlFor="couponCode">
          {t('booking.couponLabel')}
        </label>
        <div className="coupon-row">
          <input
            id="couponCode"
            type="text"
            value={couponCode}
            onChange={(e) => {
              onSetCouponCode(e.target.value);
              onSetCouponDiscount(null);
            }}
            className="form-input"
            placeholder={t('booking.couponPlaceholder')}
          />
          <button
            type="button"
            className="booking-btn secondary coupon-btn"
            onClick={validateCoupon}
            disabled={couponLoading}
          >
            {couponLoading ? "..." : t('booking.applyCoupon')}
          </button>
        </div>
        {couponDiscount && couponDiscount.valid && (
          <span className="coupon-success">
            {t('booking.couponApplied')} -${couponDiscount.discount_amount}
          </span>
        )}
        {couponDiscount && !couponDiscount.valid && (
          <span className="coupon-error">{couponDiscount.error || couponError}</span>
        )}
        {!couponDiscount && couponError && <span className="coupon-error">{couponError}</span>}
      </div>

      <div className="form-group recurring-group">
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={recurringEnabled}
            onChange={(e) => onSetRecurringEnabled(e.target.checked)}
          />
          {t('booking.recurringLabel')}
        </label>

        {recurringEnabled && (
          <div className="recurring-options">
            <div className="form-group">
              <label htmlFor="recurringFrequency">
                {t('booking.recurringFrequencyLabel')}
              </label>
              <select
                id="recurringFrequency"
                value={recurringFrequency}
                onChange={(e) => onSetRecurringFrequency(e.target.value)}
                className="form-select"
              >
                <option value="weekly">{t('booking.recurringWeekly')}</option>
                <option value="biweekly">{t('booking.recurringBiweekly')}</option>
                <option value="monthly">{t('booking.recurringMonthly')}</option>
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="recurringCount">
                {t('booking.recurringCountLabel')}
              </label>
              <input
                id="recurringCount"
                type="number"
                min={2}
                max={12}
                value={recurringCount}
                onChange={(e) => onSetRecurringCount(Number(e.target.value))}
                className="form-input"
              />
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default BookingFormFields;
