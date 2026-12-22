<template>
  <!-- The services list's renew button: the generic one, which renews by
       the product's period from data.next_payment_date, as a Mondoo scan does. -->
  <custom-renew-button v-bind="$attrs" />
</template>

<script setup>
import CustomRenewButton from "@/components/services/custom/lilbtn.vue";
</script>

<script>
export default { name: "MondooLittleButton", inheritAttrs: false };
</script>
