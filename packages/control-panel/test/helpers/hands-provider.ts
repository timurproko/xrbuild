/**
 * The Hands page's provider field is a dropdown: a hidden input carries the value and its owner lists the choices in
 * `data-options`. Page expressions read the choices through this one expression.
 */
export const PROVIDER_CHOICES = `document.querySelector('#hands-provider').closest('.dropdown').dataset.options.split('|')`;
/** The label the provider dropdown's button shows for the current value. */
export const PROVIDER_LABEL = `document.querySelector('#hands-provider').closest('.dropdown').querySelector('.dropdown-btn').textContent`;
