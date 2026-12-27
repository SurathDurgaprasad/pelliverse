// PelliVerse demo data: templates, bilingual strings, packages and the sample couple.
// Telugu strings were written for this demo; have a native speaker proofread before launch.
window.PV = {
  templates: [
    {
      id: 'gopuram', name: 'Gopuram', te: 'గోపురం',
      blurb: 'Carved temple doors swing open to rose petals.',
      bg: '#5c0f1c', panel: '#7a1426', ink: '#fff4e0', gold: '#f2b51d', petal: ['#e0475b', '#f28aa0', '#c2183a']
    },
    {
      id: 'mallepoolu', name: 'Mallepoolu', te: 'మల్లెపూలు',
      blurb: 'Jasmine strings part like a curtain on a mango-leaf green.',
      bg: '#123f2a', panel: '#1d5a3c', ink: '#fbfff8', gold: '#f6d36b', petal: ['#ffffff', '#f4f1e4', '#e9f5df']
    },
    {
      id: 'banthi', name: 'Banthi', te: 'బంతి',
      blurb: 'Marigold garlands lift away on a turmeric glow.',
      bg: '#9a2a07', panel: '#c2410c', ink: '#fff8ec', gold: '#ffd23f', petal: ['#ff9f1c', '#ffbf00', '#e85d04']
    }
  ],

  packages: [
    { id: 'basic', name: 'Basic', price: 699, items: ['Invitation website in Telugu and English', 'Countdown and venue map link', 'One template, your names and dates', 'Ready in 24 hours'] },
    { id: 'premium', name: 'Premium', price: 1499, best: true, items: ['Everything in Basic', 'Opening animation and petals', 'Photo gallery and love story', 'RSVP with guest count', 'Personal link for every guest'] },
    { id: 'cinematic', name: 'Cinematic', price: 2999, items: ['Everything in Premium', 'Custom illustrated couple', '30-second invitation video for WhatsApp', 'QR code for printed cards'] },
    { id: 'luxury', name: 'Luxury', price: 4999, items: ['Everything in Cinematic', 'Custom design from scratch', 'Guest list and RSVP management', 'Digital album after the wedding'] }
  ],

  // Fixed labels. te = Telugu, en = English.
  s: {
    blessing: { te: 'శ్రీరస్తు  శుభమస్తు  అవిఘ్నమస్తు', en: 'With the blessings of our elders' },
    title: { te: 'శుభ వివాహ ఆహ్వానం', en: 'Wedding invitation' },
    open: { te: 'ఆహ్వానం తెరవండి', en: 'Open the invitation' },
    dear: { te: 'ప్రియమైన {g} గారికి', en: 'Dear {g},' },
    invite: {
      te: 'మీరు సకుటుంబ సపరివార సమేతంగా విచ్చేసి వధూవరులను ఆశీర్వదించవలసిందిగా కోరుచున్నాము.',
      en: 'We warmly invite you and your family to bless the couple on their wedding day.'
    },
    muhurtham: { te: 'ముహూర్తం', en: 'Muhurtham' },
    countdown: { te: 'ఇంకా', en: 'Counting down' },
    days: { te: 'రోజులు', en: 'days' }, hours: { te: 'గంటలు', en: 'hours' },
    mins: { te: 'నిమిషాలు', en: 'minutes' }, secs: { te: 'సెకన్లు', en: 'seconds' },
    events: { te: 'వేడుకలు', en: 'Celebrations' },
    story: { te: 'మా కథ', en: 'Our story' },
    venue: { te: 'వేదిక', en: 'Venue' },
    map: { te: 'దారి చూడండి', en: 'Get directions' },
    cal: { te: 'క్యాలెండర్‌లో చేర్చండి', en: 'Add to Google Calendar' },
    rsvp: { te: 'మీ హాజరు తెలియజేయండి', en: 'Will you join us?' },
    yes: { te: 'వస్తాను', en: 'Yes, I will come' },
    no: { te: 'రాలేను', en: 'Sorry, I can’t' },
    send: { te: 'పంపండి', en: 'Send reply' },
    thanks: { te: 'ధన్యవాదాలు!', en: 'Thank you!' },
    await: { te: 'మీ రాకకై ఎదురుచూస్తున్నాము', en: 'We look forward to seeing you' },
    scan: { te: 'ఈ ఆహ్వానాన్ని స్కాన్ చేయండి', en: 'Scan to open this invitation' }
  },

  eventNames: {
    haldi: { te: 'పెళ్లికూతురు వేడుక', en: 'Pellikuthuru ceremony' },
    wedding: { te: 'కళ్యాణం', en: 'Wedding' },
    reception: { te: 'విందు', en: 'Reception dinner' }
  },

  teWeek: ['ఆదివారం', 'సోమవారం', 'మంగళవారం', 'బుధవారం', 'గురువారం', 'శుక్రవారం', 'శనివారం'],
  teMonth: ['జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'మే', 'జూన్', 'జూలై', 'ఆగస్టు', 'సెప్టెంబరు', 'అక్టోబరు', 'నవంబరు', 'డిసెంబరు'],

  // Fictional sample couple.
  sample: {
    template: 'gopuram', lang: 'both',
    brideEn: 'Ananya', brideTe: 'అనన్య', groomEn: 'Karthik', groomTe: 'కార్తీక్',
    date: '2027-02-19', time: '10:42',
    haldi: '2027-02-17T10:00', reception: '2027-02-19T19:30',
    venue: 'Sri Lakshmi Kalyana Mandapam', address: 'Road No. 12, Banjara Hills, Hyderabad',
    story: 'We met in a college robotics club in 2019.\nKarthik lost the competition and found a friend.\nFive years and many filter coffees later, our families said yes.',
    guests: 'Ravi Uncle\nSujatha Aunty\nPriya and family'
  }
};
