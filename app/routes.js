const govukPrototypeKit = require('govuk-prototype-kit')
const router = govukPrototypeKit.requests.setupRouter()

const libraries = ['Birmingham', 'Coventry', 'Wolverhampton']
const accessOptions = ['Seated experience', 'Captions', 'Wheelchair access']
const times = ['10:00', '12:00', '15:00', '17:30']

function dateInTwoWeeks () {
  const today = new Date()
  const latest = new Date(today)
  latest.setDate(today.getDate() + 14)
  const dateValue = date => [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('-')
  return { earliest: dateValue(today), latest: dateValue(latest) }
}

function formatDate (date) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(new Date(date))
}

const questions = [
  {
    path: 'access-needs',
    title: 'Do you have any access needs?',
    options: { accessOptions },
    validate (body) {
      return ['yes', 'no'].includes(body['access-needs'])
        ? []
        : [['access-needs', 'Select yes if you have access needs']]
    },
    save (body, data) {
      const selected = [body['access-options']].flat()
      data['access-options'] = body['access-needs'] === 'yes'
        ? accessOptions.filter(option => selected.includes(option))
        : []
    }
  },
  {
    path: 'choose-library',
    title: 'Choose a library',
    options: { libraries },
    validate (body) {
      return libraries.includes(body.library) ? [] : [['library', 'Select a library']]
    }
  },
  {
    path: 'date-and-time',
    title: 'Choose a date and time',
    options: { times },
    validate (body) {
      const { earliest, latest } = dateInTwoWeeks()
      const date = body['booking-date']
      const errors = []
      if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          date < earliest || date > latest || !Number.isFinite(Date.parse(date)) ||
          new Date(date).toISOString().slice(0, 10) !== date) {
        errors.push(['booking-date', 'Enter a date from today up to 14 days in advance'])
      }
      if (!times.includes(body['booking-time'])) {
        errors.push(['booking-time', 'Select a time'])
      }
      return errors
    }
  },
  {
    path: 'contact-details',
    title: 'Enter your contact details',
    validate (body) {
      const errors = []
      if (typeof body['full-name'] !== 'string' || !body['full-name'].trim()) {
        errors.push(['full-name', 'Enter your full name'])
      }
      if (typeof body.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) {
        errors.push(['email', 'Enter an email address in the correct format, like name@example.com'])
      }
      if (!['yes', 'no'].includes(body['text-reminder'])) {
        errors.push(['text-reminder', 'Select yes if you want a text reminder'])
      }
      if (body['text-reminder'] === 'yes' &&
          (typeof body['mobile-number'] !== 'string' ||
           !/^\+?\d{10,15}$/.test(body['mobile-number'].replace(/[\s()-]/g, '')))) {
        errors.push(['mobile-number', 'Enter a mobile phone number'])
      }
      return errors
    },
    save (body, data) {
      data['full-name'] = body['full-name'].trim()
      data.email = body.email.trim()
      if (body['text-reminder'] === 'no') {
        delete data['mobile-number']
      }
    }
  }
]

router.get(['/age-eligibility', '/age-eligibility.html'], (req, res) => {
  res.render('age-eligibility.html', {
    age: req.session.data.age,
    editing: req.query._change === 'yes'
  })
})

router.post('/age-eligibility', (req, res) => {
  const age = typeof req.body?.age === 'string' ? req.body.age.trim() : ''
  const ageInYears = Number(age)
  const data = req.session.data
  const editing = req.body._change === 'yes'

  delete data.bookingComplete
  if (!/^\d+$/.test(age) || !Number.isSafeInteger(ageInYears)) {
    delete data.ageEligible
    delete data.isAged13To15
    delete data.adultRequired
    return res.render('age-eligibility.html', {
      age,
      editing,
      ageError: 'Enter your age as a whole number'
    })
  }

  data.age = age
  data.ageEligible = ageInYears >= 13
  data.isAged13To15 = ageInYears >= 13 && ageInYears <= 15
  data.adultRequired = data.isAged13To15

  if (!data.ageEligible) {
    return res.redirect('/not-eligible')
  }

  return res.redirect(editing ? '/check-answers' : '/access-needs')
})

router.get(['/not-eligible', '/not-eligible.html'], (req, res) => {
  res.render('not-eligible.html')
})

function firstIncompleteStep (data, steps = questions) {
  if (data.ageEligible !== true) {
    return data.ageEligible === false ? '/not-eligible' : '/age-eligibility'
  }

  const incomplete = steps.find(step => step.validate(data).length)
  return incomplete && '/' + incomplete.path
}

questions.forEach((step, index) => {
  const path = '/' + step.path
  const previous = index === 0 ? '/age-eligibility' : '/' + questions[index - 1].path
  const next = questions[index + 1] ? '/' + questions[index + 1].path : '/check-answers'

  function renderQuestion (res, editing, validationErrors = []) {
    const errors = Object.fromEntries(validationErrors)
    const errorList = validationErrors.map(([field, text]) => ({ href: '#' + field, text }))
    res.render(step.path + '.html', {
      ...step.options,
      title: step.title,
      formAction: path,
      backHref: editing ? '/check-answers' : previous,
      editing,
      errors,
      errorList
    })
  }

  router.get([path, path + '.html'], (req, res) => {
    const incomplete = firstIncompleteStep(req.session.data, questions.slice(0, index))
    if (incomplete) return res.redirect(incomplete)
    return renderQuestion(res, req.query._change === 'yes')
  })

  router.post(path, (req, res) => {
    const data = req.session.data
    const incomplete = firstIncompleteStep(data, questions.slice(0, index))
    if (incomplete) return res.redirect(incomplete)

    delete data.bookingComplete
    const editing = req.body._change === 'yes'
    const errors = step.validate(req.body)
    if (errors.length) return renderQuestion(res, editing, errors)

    step.save?.(req.body, data)
    return res.redirect(editing ? '/check-answers' : next)
  })
})

router.get(['/check-answers', '/check-answers.html'], (req, res) => {
  const data = req.session.data
  const incomplete = firstIncompleteStep(data)
  if (incomplete) return res.redirect(incomplete)

  const accessNeeds = data['access-needs'] === 'yes'
  const textReminder = data['text-reminder'] === 'yes'
  const rows = [
    ['Age', data.age, 'age-eligibility'],
    ['Access needs', accessNeeds ? 'Yes' : 'No', 'access-needs']
  ]
  if (accessNeeds && data['access-options']?.length) {
    rows.push(['Access arrangements', data['access-options'].join(', '), 'access-needs'])
  }
  rows.push(
    ['Library', data.library, 'choose-library'],
    ['Date', formatDate(data['booking-date']), 'date-and-time'],
    ['Time', data['booking-time'], 'date-and-time'],
    ['Full name', data['full-name'], 'contact-details'],
    ['Email address', data.email, 'contact-details'],
    ['Text reminder', textReminder ? 'Yes' : 'No', 'contact-details']
  )
  if (textReminder) rows.push(['Mobile phone number', data['mobile-number'], 'contact-details'])

  return res.render('check-answers.html', {
    rows: rows.map(([label, value, path]) => ({
      key: { text: label },
      value: { text: value },
      actions: {
        items: [{ href: '/' + path + '?_change=yes', text: 'Change', visuallyHiddenText: label }]
      }
    }))
  })
})

router.post('/confirmation', (req, res) => {
  const data = req.session.data
  const incomplete = firstIncompleteStep(data)
  if (incomplete) return res.redirect(incomplete)
  data.bookingComplete = true
  return res.redirect('/confirmation')
})

router.get(['/confirmation', '/confirmation.html'], (req, res) => {
  const data = req.session.data
  if (!data.bookingComplete) return res.redirect('/check-answers')
  return res.render('confirmation.html', { bookingDate: formatDate(data['booking-date']) })
})
