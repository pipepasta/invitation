/**
 * The reply as it reads on paper: who comes and the message to the couple. The client writes it from the
 * form as the guest fills it in, and the same reply again on the card the kingfisher carries away.
 */
export function Slip() {
  return (
    <div class="slip" data-slip>
      <p class="tw">Kindly reply</p>
      <div class="who" data-slip-guests></div>
      <p class="words" data-slip-message></p>
    </div>
  );
}
