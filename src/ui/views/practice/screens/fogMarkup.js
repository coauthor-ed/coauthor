/** Fog banks over a stage. data-left on the host says how many are still there (3 to 0). */
export const fogMarkup = (left = 3) => `<div class="fogbanks" data-left="${left}" aria-hidden="true">
  <i class="fb1"></i><i class="fb2"></i><i class="fb3"></i>
</div>`;
