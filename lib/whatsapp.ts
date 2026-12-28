/** Opens WhatsApp with a message ready to send. Indian 10-digit numbers get the 91 prefix. */
export function whatsappLink(phone: string, text: string) {
  const raw = phone.replace(/\D/g, "");
  return `https://wa.me/${raw.length === 10 ? `91${raw}` : raw}?text=${encodeURIComponent(text)}`;
}

export const askForPhotosText = (name: string, url: string) =>
  `Hello ${name}, please add photos for your doctor before your consultation: ${url}\nOnly the doctor can see them.`;
