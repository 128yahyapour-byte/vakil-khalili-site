/* قراردادساز VK Legal Commerce — انتخاب قالب، فرم مرحله‌ای، پیش‌نمایش زنده،
 * ذخیره‌ی پیش‌نویس، تاریخچه‌ی نسخه‌ها، خروجی Word/PDF و سفارش بازبینی تخصصی.
 * بدون کتابخانه‌ی بیرونی؛ اعتبارسنجی سرور همیشه ملاک نهایی است.
 */
(function () {
	'use strict';

	var app = document.getElementById('vk-contract-app');
	var bootstrapEl = document.getElementById('vk-contract-bootstrap');
	if (!app || !bootstrapEl || typeof window.VK_CONTRACT === 'undefined') {
		return;
	}

	var rest = window.VK_CONTRACT.rest;
	var nonce = window.VK_CONTRACT.nonce;
	var baseUrl = window.VK_CONTRACT.url;
	var DATA = {};
	try {
		DATA = JSON.parse(bootstrapEl.textContent || '{}');
	} catch (error) {
		DATA = {};
	}

	var STR = {
		placeholder: '………………',
		steps: DATA.steps || {},
		templatesTitle: 'پنل قالب‌های قرارداد',
		templatesLead: 'یک قالب را انتخاب کنید، فرم مرحله‌ای را پر کنید و پیش‌نمایش زنده را ببینید. متن نهایی از قالب مصوب دفتر ساخته می‌شود و هوش مصنوعی فقط نقش دستیار دارد.',
		draftsTitle: 'پیش‌نویس‌های من',
		noTemplates: 'هنوز قالب قراردادی در پنل مدیریت منتشر نشده است؛ به‌زودی قالب‌ها اضافه می‌شوند.',
		noDrafts: 'هنوز پیش‌نویسی ذخیره نکرده‌اید.',
		useTemplate: 'استفاده از این قالب',
		fieldCount: 'فیلد',
		clauseCount: 'ماده',
		openDraft: 'ادامه‌ی ویرایش',
		backToPanel: 'بازگشت به پنل قالب‌ها',
		codeLabel: 'کد یکتای سند',
		codePending: 'پس از نخستین ذخیره صادر می‌شود',
		versionLabel: 'نسخه',
		statusLabel: 'وضعیت',
		prev: 'مرحله‌ی قبل',
		next: 'مرحله‌ی بعد',
		save: 'ذخیره‌ی پیش‌نویس',
		saving: 'در حال ذخیره…',
		savingVersion: 'پیش‌نویس ذخیره شد (نسخه‌ی ',
		noChange: 'تغییری برای ذخیره نبود.',
		previewTitle: 'پیش‌نمایش زنده',
		previewNote: 'پیش‌نمایش فقط راهنماست؛ متن نهایی پس از ذخیره از قالب مصوب دفتر ساخته می‌شود.',
		exportTitle: 'خروجی سند',
		exportWord: 'خروجی Word',
		exportPdf: 'خروجی PDF (چاپ مرورگر)',
		exportFirst: 'برای گرفتن خروجی، ابتدا پیش‌نویس را ذخیره کنید.',
		reviewTitle: 'سفارش بازبینی تخصصی',
		reviewFee: 'هزینه‌ی بازبینی تخصصی: ',
		reviewNoFee: 'مبلغ بازبینی هنوز در پنل مدیریت تعیین نشده است.',
		reviewOrder: 'سفارش بازبینی تخصصی',
		reviewPay: 'ادامه‌ی پرداخت در فروشگاه',
		reviewOrdering: 'در حال ساخت سفارش…',
		reviewSaveFirst: 'برای سفارش بازبینی، ابتدا پیش‌نویس را ذخیره کنید.',
		reviewOnSaved: 'بازبینی روی آخرین نسخه‌ی ذخیره‌شده انجام می‌شود؛ تغییرهای ذخیره‌نشده را ابتدا ذخیره کنید.',
		reviewPaid: 'پرداخت این بازبینی ثبت شده است.',
		historyTitle: 'نسخه‌بندی و تاریخچه',
		historyEmpty: 'هنوز نسخه‌ای ثبت نشده است.',
		historyView: 'مشاهده',
		historyRestore: 'بازگشت به این نسخه',
		historyCurrent: 'همین نسخه‌ی جاری',
		historyViewing: 'در حال مشاهده‌ی نسخه‌ی ',
		historyBack: 'بازگشت به نسخه‌ی جاری',
		assistantTitle: 'دستیار (پیشنهاد)',
		assistantLead: 'دستیار فقط پیشنهاد می‌دهد؛ متن را می‌بینید و خودتان درج می‌کنید. متن نهایی همیشه از قالب مصوب دفتر ساخته می‌شود.',
		assistantField: 'فیلد برای پیشنهاد',
		assistantAsk: 'درخواست پیشنهاد از دستیار',
		assistantInsert: 'درج پیشنهاد',
		assistantNoField: 'فیلد متنی آزادی برای درج پیشنهاد نیست؛ متن را از اینجا کپی کنید.',
		assistantBusy: 'در حال گرفتن پیشنهاد…',
		errorPrefix: 'خطا: ',
		requiredMark: ' *',
		errorsTitle: 'این بخش‌ها کامل نیست:',
		reviewConfirm: 'مبلغ بازبینی از طریق فروشگاه پرداخت می‌شود و پس از تأیید پرداخت، کارشناس سند را بررسی می‌کند.',
		loading: 'در حال بارگذاری…'
	};

	var state = {
		view: 'panel',
		templates: DATA.templates || [],
		drafts: DATA.drafts || [],
		template: null,
		draftId: 0,
		code: '',
		status: 'draft',
		version: 0,
		versions: [],
		review: null,
		values: {},
		stepIndex: 0,
		errors: {},
		message: '',
		messageKind: '',
		busy: false,
		busyText: '',
		previewVersion: 0,
		previewVersionData: null,
		assistant: null,
		assistantField: '',
		fee: Number(DATA.fee || 0),
		currency: DATA.currency || 'IRT',
		statusLabels: DATA.statusLabels || {},
		reviewLabels: DATA.reviewLabels || {}
	};

	/* ---------- ابزارهای کوچک ---------- */

	function esc(value) {
		return String(value == null ? '' : value)
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;')
			.replace(/'/g, '&#39;');
	}

	function nl2br(value) {
		return esc(value).replace(/\n/g, '<br>');
	}

	function faNum(value) {
		try {
			return Number(value).toLocaleString('fa-IR');
		} catch (error) {
			return String(value);
		}
	}

	function faDate(value) {
		if (!value) {
			return '—';
		}
		try {
			var date = new Date(String(value).replace(' ', 'T') + (String(value).indexOf('Z') === -1 ? 'Z' : ''));
			if (isNaN(date.getTime())) {
				return String(value);
			}
			return date.toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' });
		} catch (error) {
			return String(value);
		}
	}

	function toLatinDigits(value) {
		return String(value || '')
			.replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
			.replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); });
	}

	function moneyLabel() {
		return state.currency === 'IRR' ? 'ریال' : 'تومان';
	}

	function api(path, options) {
		options = options || {};
		return fetch(rest + path, {
			method: options.method || 'GET',
			credentials: 'same-origin',
			headers: {
				'X-WP-Nonce': nonce,
				'Content-Type': 'application/json'
			},
			body: options.body ? JSON.stringify(options.body) : undefined
		}).then(function (response) {
			return response.json().then(function (json) {
				if (!response.ok) {
					var error = new Error(json && json.message ? json.message : 'خطا در ارتباط با سرور');
					if (json && json.data && json.data.errors) {
						error.errors = json.data.errors;
					}
					throw error;
				}
				return json;
			});
		});
	}

	/* ---------- منطق قالب (هم‌ارز TemplateSchema.php) ---------- */

	function conditionMet(condition, values) {
		if (!condition || !condition.field) {
			return true;
		}
		var current = Object.prototype.hasOwnProperty.call(values, condition.field) ? String(values[condition.field]) : '';
		if (Object.prototype.hasOwnProperty.call(condition, 'in') && Array.isArray(condition.in)) {
			return condition.in.map(String).indexOf(current) !== -1;
		}
		if (Object.prototype.hasOwnProperty.call(condition, 'equals')) {
			if (typeof condition.equals === 'boolean') {
				return (current !== '' && current !== '0') === condition.equals;
			}
			return current === String(condition.equals);
		}
		return true;
	}

	function fieldVisible(field, values) {
		return conditionMet(field.show_if, values);
	}

	function fieldById(definition, id) {
		var fields = definition && definition.fields ? definition.fields : [];
		for (var i = 0; i < fields.length; i += 1) {
			if (fields[i].id === id) {
				return fields[i];
			}
		}
		return null;
	}

	function displayValue(field, value) {
		var text = value == null ? '' : String(value);
		if (field && field.type === 'checkbox') {
			return text === '1' ? 'بله' : 'خیر';
		}
		return text.trim() === '' ? STR.placeholder : text.trim();
	}

	function replacePlaceholders(text, definition, values) {
		return String(text || '').replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/g, function (match, id) {
			var field = fieldById(definition, id);
			if (!field) {
				return match;
			}
			return displayValue(field, values[id]);
		});
	}

	function renderContract(definition, values, meta) {
		var title = meta && meta.title ? String(meta.title) : 'قرارداد';
		var intro = replacePlaceholders(definition.intro || '', definition, values);
		var blocks = [];
		var clauses = definition.clauses || [];
		for (var i = 0; i < clauses.length; i += 1) {
			var clause = clauses[i];
			if (!conditionMet(clause.show_if, values)) {
				continue;
			}
			blocks.push({
				id: clause.id,
				type: clause.type,
				title: clause.title || '',
				text: replacePlaceholders(clause.text || '', definition, values)
			});
		}
		return {
			title: title,
			code: meta && meta.code ? String(meta.code) : '',
			intro: intro,
			blocks: blocks
		};
	}

	function validateField(field, values) {
		var value = Object.prototype.hasOwnProperty.call(values, field.id) ? String(values[field.id] || '') : '';
		var required = !!field.required;

		if (field.type === 'checkbox') {
			return required && value !== '1' ? 'این گزینه باید علامت زده شود.' : '';
		}
		if (value.trim() === '') {
			return required ? 'این فیلد الزامی است.' : '';
		}
		if (field.type === 'number' && !/^-?\d+(\.\d+)?$/.test(toLatinDigits(value))) {
			return 'عدد معتبر وارد کنید.';
		}
		if (field.type === 'select' && (field.options || []).map(String).indexOf(value) === -1) {
			return 'گزینه‌ی معتبر انتخاب کنید.';
		}
		return '';
	}

	function validateAll(definition, values) {
		var errors = {};
		var fields = definition.fields || [];
		for (var i = 0; i < fields.length; i += 1) {
			if (!fieldVisible(fields[i], values)) {
				continue;
			}
			var message = validateField(fields[i], values);
			if (message) {
				errors[fields[i].id] = message;
			}
		}
		return errors;
	}

	/* ---------- وضعیت و ناوبری ---------- */

	function setMessage(text, kind) {
		state.message = text || '';
		state.messageKind = kind || '';
	}

	function applyDraft(draft) {
		if (!draft) {
			return;
		}
		state.draftId = Number(draft.id) || 0;
		state.code = draft.code || '';
		state.status = draft.status || 'draft';
		state.version = Number(draft.version) || 0;
		state.versions = draft.versions || [];
		state.review = draft.review || null;
		state.values = draft.values || {};
		state.previewVersion = 0;
		state.previewVersionData = null;
		if (draft.template) {
			state.template = {
				id: Number(draft.template.id) || Number(draft.template_id) || 0,
				title: draft.template.title || draft.title || '',
				description: draft.template.description || (draft.template.definition && draft.template.definition.description) || '',
				definition: draft.template.definition || {}
			};
		}
	}

	function openTemplate(templateId) {
		var found = null;
		for (var i = 0; i < state.templates.length; i += 1) {
			if (Number(state.templates[i].id) === Number(templateId)) {
				found = state.templates[i];
				break;
			}
		}
		if (!found) {
			setMessage('قالب انتخاب‌شده پیدا نشد.', 'error');
			state.view = 'panel';
			render();
			return;
		}
		state.template = found;
		state.draftId = 0;
		state.code = '';
		state.status = 'draft';
		state.version = 0;
		state.versions = [];
		state.review = null;
		state.values = {};
		state.stepIndex = 0;
		state.errors = {};
		state.assistant = null;
		state.previewVersion = 0;
		state.view = 'builder';
		setMessage('', '');
		render();
	}

	function openDraft(draftId) {
		state.busy = true;
		state.busyText = STR.loading;
		render();
		api('/contracts/drafts/' + encodeURIComponent(draftId))
			.then(function (draft) {
				applyDraft(draft);
				state.stepIndex = 0;
				state.errors = {};
				state.assistant = null;
				state.view = 'builder';
				state.busy = false;
				setMessage('', '');
				render();
			})
			.catch(function (error) {
				state.busy = false;
				state.view = 'panel';
				setMessage(error.message, 'error');
				render();
			});
	}

	function updateUrl() {
		if (!state.draftId || !window.history || !window.history.replaceState) {
			return;
		}
		try {
			window.history.replaceState(null, '', baseUrl + '?draft=' + state.draftId);
		} catch (error) {
			/* نشانی صفحه دست‌نخورده می‌ماند */
		}
	}

	function currentStepFields() {
		var definition = state.template ? state.template.definition || {} : {};
		var stepId = stepIds()[state.stepIndex];
		var out = [];
		(state.template ? definition.fields || [] : []).forEach(function (field) {
			if (field.step === stepId) {
				out.push(field);
			}
		});
		return out;
	}

	function stepIds() {
		return Object.keys(STR.steps);
	}

	function stepTitle(stepId) {
		return STR.steps[stepId] || stepId;
	}

	function jumpToFirstError(definition, errors) {
		var fields = definition.fields || [];
		for (var i = 0; i < fields.length; i += 1) {
			if (errors[fields[i].id]) {
				var index = stepIds().indexOf(fields[i].step);
				if (index !== -1) {
					state.stepIndex = index;
				}
				return;
			}
		}
	}

	/* ---------- کنش‌ها ---------- */

	function saveDraft() {
		if (!state.template || state.busy) {
			return;
		}
		var definition = state.template.definition || {};
		var errors = validateAll(definition, state.values);
		state.errors = errors;

		if (Object.keys(errors).length > 0) {
			jumpToFirstError(definition, errors);
			setMessage('برخی فیلدها کامل یا درست نیستند؛ موارد مشخص‌شده را اصلاح کنید.', 'error');
			render();
			return;
		}

		var previousVersion = state.version;
		var wasNew = !state.draftId;
		state.busy = true;
		state.busyText = STR.saving;
		setMessage('', '');
		render();

		var request = state.draftId
			? api('/contracts/drafts/' + state.draftId, { method: 'POST', body: { values: state.values } })
			: api('/contracts/drafts', { method: 'POST', body: { template_id: state.template.id, values: state.values } });

		request
			.then(function (draft) {
				applyDraft(draft);
				state.errors = {};
				state.busy = false;
				state.view = 'builder';
				if (wasNew || draft.version > previousVersion) {
					setMessage(STR.savingVersion + faNum(draft.version) + ') — ' + STR.codeLabel + ': ' + state.code, 'ok');
				} else {
					setMessage(STR.noChange, 'ok');
				}
				updateUrl();
				refreshDraftList();
				render();
			})
			.catch(function (error) {
				state.busy = false;
				if (error.errors) {
					state.errors = error.errors;
					jumpToFirstError(definition, error.errors);
				}
				setMessage(error.message, 'error');
				render();
			});
	}

	function refreshDraftList() {
		api('/contracts/drafts')
			.then(function (json) {
				state.drafts = json.items || [];
			})
			.catch(function () { /* فهرست در پنل بعدی تازه می‌شود */ });
	}

	function viewVersion(versionNumber) {
		if (!state.draftId) {
			return;
		}
		state.busy = true;
		state.busyText = STR.loading;
		render();
		api('/contracts/drafts/' + state.draftId + '/versions/' + versionNumber)
			.then(function (snapshot) {
				state.previewVersion = Number(snapshot.version) || versionNumber;
				state.previewVersionData = snapshot;
				state.busy = false;
				render();
			})
			.catch(function (error) {
				state.busy = false;
				setMessage(error.message, 'error');
				render();
			});
	}

	function restoreVersion(versionNumber) {
		if (!state.draftId || state.busy) {
			return;
		}
		state.busy = true;
		state.busyText = STR.loading;
		render();
		api('/contracts/drafts/' + state.draftId + '/restore', { method: 'POST', body: { version: versionNumber } })
			.then(function (draft) {
				applyDraft(draft);
				state.errors = {};
				state.busy = false;
				setMessage('نسخه‌ی ' + faNum(versionNumber) + ' به‌عنوان نسخه‌ی تازه (' + faNum(state.version) + ') بازگردانده شد.', 'ok');
				render();
			})
			.catch(function (error) {
				state.busy = false;
				setMessage(error.message, 'error');
				render();
			});
	}

	function orderReview() {
		if (!state.template || state.busy) {
			return;
		}
		if (!state.draftId) {
			setMessage(STR.reviewSaveFirst, 'error');
			render();
			return;
		}
		state.busy = true;
		state.busyText = STR.reviewOrdering;
		render();
		api('/contracts/drafts/' + state.draftId + '/review', { method: 'POST', body: {} })
			.then(function (checkout) {
				state.review = {
					status: checkout.status || 'awaiting_payment',
					order_id: checkout.order_id || 0,
					amount: checkout.amount || state.fee,
					currency: state.currency,
					payment_url: checkout.payment_url || ''
				};
				state.status = 'review_ordered';
				state.busy = false;
				setMessage('سفارش بازبینی ساخته شد؛ برای پرداخت روی «ادامه‌ی پرداخت در فروشگاه» بزنید.', 'ok');
				render();
			})
			.catch(function (error) {
				state.busy = false;
				setMessage(error.message, 'error');
				render();
			});
	}

	function askAssistant() {
		if (!state.template || state.busy) {
			return;
		}
		var definition = state.template.definition || {};
		var fieldId = state.assistantField;
		if (!fieldId) {
			var candidates = (definition.fields || []).filter(function (field) {
				return (field.type === 'textarea' || field.type === 'text') && fieldVisible(field, state.values);
			});
			fieldId = candidates.length ? candidates[0].id : '';
		}
		if (!state.draftId) {
			setMessage(STR.reviewSaveFirst, 'error');
			render();
			return;
		}
		state.busy = true;
		state.busyText = STR.assistantBusy;
		render();
		api('/contracts/drafts/' + state.draftId + '/assist', {
			method: 'POST',
			body: { field_id: fieldId, text: state.values[fieldId] || '' }
		})
			.then(function (result) {
				state.assistant = result;
				state.assistantField = fieldId;
				state.busy = false;
				render();
			})
			.catch(function (error) {
				state.busy = false;
				setMessage(error.message, 'error');
				render();
			});
	}

	function insertSuggestion(text) {
		var definition = state.template.definition || {};
		var target = null;
		if (state.assistantField) {
			var candidate = fieldById(definition, state.assistantField);
			if (candidate && candidate.type !== 'checkbox' && candidate.type !== 'select' && fieldVisible(candidate, state.values)) {
				target = candidate;
			}
		}
		if (!target) {
			var fields = definition.fields || [];
			for (var i = 0; i < fields.length; i += 1) {
				if (fields[i].type === 'textarea' && fieldVisible(fields[i], state.values)) {
					target = fields[i];
					break;
				}
			}
		}
		if (!target) {
			setMessage(STR.assistantNoField, 'error');
			render();
			return;
		}
		var existing = String(state.values[target.id] || '').trim();
		state.values[target.id] = existing ? existing + '\n' + text : text;
		state.assistantField = target.id;
		setMessage('پیشنهاد دستیار در فیلد «' + target.label + '» درج شد؛ متن را ویرایش کنید و پیش‌نویس را ذخیره کنید.', 'ok');
		render();
	}

	/* ---------- رندر ---------- */

	function render() {
		if (state.busy && !state.template) {
			app.innerHTML = '<p class="vk-contract__loading">' + esc(state.busyText || STR.loading) + '</p>';
			return;
		}
		if (state.view === 'builder' && state.template) {
			renderBuilder();
		} else {
			renderPanel();
		}
	}

	function messageHtml() {
		if (!state.message) {
			return '';
		}
		return '<p class="vk-contract__message vk-contract__message--' + esc(state.messageKind || 'info') +
			'" role="status">' + esc(state.message) + '</p>';
	}

	function renderPanel() {
		var html = '';
		html += '<div class="vk-contract__panel-head">';
		html += '<h2>' + esc(STR.templatesTitle) + '</h2>';
		html += '<p>' + esc(STR.templatesLead) + '</p>';
		html += '</div>';
		html += messageHtml();

		if (!state.templates.length) {
			html += '<p class="vk-contract__note">' + esc(STR.noTemplates) + '</p>';
		} else {
			html += '<div class="vk-contract__cards">';
			state.templates.forEach(function (template) {
				var definition = template.definition || {};
				var fieldCount = (definition.fields || []).length;
				var clauseCount = (definition.clauses || []).length;
				html += '<article class="vk-contract__card vk-contract__card--template">';
				html += '<h3>' + esc(template.title) + '</h3>';
				if (template.description) {
					html += '<p class="vk-contract__muted">' + esc(template.description) + '</p>';
				}
				html += '<p class="vk-contract__meta">' + esc(faNum(fieldCount)) + ' ' + esc(STR.fieldCount) + ' — ' + esc(faNum(clauseCount)) + ' ' + esc(STR.clauseCount) + '</p>';
				html += '<button type="button" class="vk-contract__btn vk-contract__btn--gold" data-action="open-template" data-id="' + esc(template.id) + '">' + esc(STR.useTemplate) + '</button>';
				html += '</article>';
			});
			html += '</div>';
		}

		html += '<section class="vk-contract__drafts">';
		html += '<h2>' + esc(STR.draftsTitle) + '</h2>';
		if (!state.drafts.length) {
			html += '<p class="vk-contract__note">' + esc(STR.noDrafts) + '</p>';
		} else {
			html += '<table class="vk-contract__table"><thead><tr><th>عنوان</th><th>' + esc(STR.codeLabel) + '</th><th>' + esc(STR.statusLabel) + '</th><th>' + esc(STR.versionLabel) + '</th><th>به‌روزرسانی</th><th></th></tr></thead><tbody>';
			state.drafts.forEach(function (draft) {
				html += '<tr>';
				html += '<td>' + esc(draft.title) + '</td>';
				html += '<td><code>' + esc(draft.code) + '</code></td>';
				html += '<td>' + esc(state.statusLabels[draft.status] || draft.status) + '</td>';
				html += '<td>' + esc(faNum(draft.version)) + '</td>';
				html += '<td>' + esc(faDate(draft.updated_at)) + '</td>';
				html += '<td><button type="button" class="vk-contract__btn vk-contract__btn--small" data-action="open-draft" data-id="' + esc(draft.id) + '">' + esc(STR.openDraft) + '</button></td>';
				html += '</tr>';
			});
			html += '</tbody></table>';
		}
		html += '</section>';
		app.innerHTML = html;
	}

	function renderBuilder() {
		var template = state.template;
		var definition = template.definition || {};
		var steps = stepIds();
		var stepId = steps[state.stepIndex] || steps[0] || 'subject';
		var fields = (definition.fields || []).filter(function (field) {
			return field.step === stepId;
		});

		var rendered = state.previewVersionData && state.previewVersionData.rendered
			? state.previewVersionData.rendered
			: renderContract(definition, state.values, { title: template.title, code: state.code });

		var html = '';
		html += '<div class="vk-contract__top">';
		html += '<button type="button" class="vk-contract__btn vk-contract__btn--ghost" data-action="back-panel">' + esc(STR.backToPanel) + '</button>';
		html += '<div class="vk-contract__docinfo">';
		html += '<h2>' + esc(template.title) + '</h2>';
		html += '<p class="vk-contract__meta">' + esc(STR.codeLabel) + ': <code>' + esc(state.code || STR.codePending) + '</code>';
		if (state.draftId) {
			html += ' — ' + esc(STR.versionLabel) + ': ' + esc(faNum(state.version)) + ' — ' + esc(STR.statusLabel) + ': ' + esc(state.statusLabels[state.status] || state.status);
		}
		html += '</p>';
		html += '</div>';
		html += '</div>';
		html += messageHtml();

		html += '<div class="vk-contract__grid">';
		html += '<section class="vk-contract__panel">';
		html += '<ol class="vk-contract__steps" aria-label="مراحل قرارداد">';
		steps.forEach(function (id, index) {
			var active = index === state.stepIndex;
			var done = index < state.stepIndex;
			html += '<li><button type="button" class="vk-contract__step' + (active ? ' is-active' : '') + (done ? ' is-done' : '') +
				'" data-action="go-step" data-index="' + index + '"' + (active ? ' aria-current="step"' : '') + '>' +
				'<span class="vk-contract__step-num">' + esc(faNum(index + 1)) + '</span>' +
				'<span>' + esc(stepTitle(id)) + '</span></button></li>';
		});
		html += '</ol>';

		if (!fields.length) {
			html += '<p class="vk-contract__note">در این مرحله فیلدی تعریف نشده است؛ می‌توانید به مرحله‌ی بعد بروید.</p>';
		} else {
			html += '<div class="vk-contract__fields">';
			fields.forEach(function (field) {
				html += fieldHtml(field);
			});
			html += '</div>';
		}

		var errorIds = Object.keys(state.errors).filter(function (id) {
			return state.errors[id];
		});
		if (errorIds.length) {
			html += '<div class="vk-contract__errors" role="alert"><strong>' + esc(STR.errorsTitle) + '</strong><ul>';
			errorIds.forEach(function (id) {
				var field = fieldById(definition, id);
				html += '<li>' + esc(field ? field.label : id) + ': ' + esc(state.errors[id]) + '</li>';
			});
			html += '</ul></div>';
		}

		html += '<div class="vk-contract__actions">';
		html += '<button type="button" class="vk-contract__btn vk-contract__btn--ghost" data-action="prev-step"' + (state.stepIndex === 0 ? ' disabled' : '') + '>' + esc(STR.prev) + '</button>';
		html += '<button type="button" class="vk-contract__btn vk-contract__btn--ghost" data-action="next-step"' + (state.stepIndex >= steps.length - 1 ? ' disabled' : '') + '>' + esc(STR.next) + '</button>';
		html += '<button type="button" class="vk-contract__btn vk-contract__btn--gold" data-action="save"' + (state.busy ? ' disabled' : '') + '>' + esc(state.busy ? state.busyText : STR.save) + '</button>';
		html += '</div>';
		html += '</section>';

		html += '<aside class="vk-contract__side">';
		html += '<section class="vk-contract__card vk-contract__card--preview">';
		html += '<h3>' + esc(STR.previewTitle) + '</h3>';
		if (state.previewVersionData) {
			html += '<div class="vk-contract__banner">' + esc(STR.historyViewing) + esc(faNum(state.previewVersion)) +
				' <button type="button" class="vk-contract__linkbtn" data-action="close-version">' + esc(STR.historyBack) + '</button></div>';
		}
		html += '<div class="vk-contract__preview" id="vk-contract-preview">' + previewHtml(rendered) + '</div>';
		html += '<p class="vk-contract__muted">' + esc(STR.previewNote) + '</p>';
		html += '</section>';

		html += '<section class="vk-contract__card">';
		html += '<h3>' + esc(STR.exportTitle) + '</h3>';
		if (state.draftId) {
			html += '<div class="vk-contract__actions vk-contract__actions--tight">';
			html += '<a class="vk-contract__btn vk-contract__btn--small" href="' + esc(baseUrl + '?draft=' + state.draftId + '&export=word') + '">' + esc(STR.exportWord) + '</a>';
			html += '<button type="button" class="vk-contract__btn vk-contract__btn--small" data-action="export-pdf">' + esc(STR.exportPdf) + '</button>';
			html += '</div>';
		} else {
			html += '<p class="vk-contract__muted">' + esc(STR.exportFirst) + '</p>';
		}
		html += '</section>';

		html += reviewCardHtml();
		html += historyCardHtml();
		html += assistantCardHtml();

		html += '</aside>';
		html += '</div>';

		app.innerHTML = html;
		refreshVisibility();
	}

	function fieldHtml(field) {
		var id = 'vk-f-' + field.id;
		var value = Object.prototype.hasOwnProperty.call(state.values, field.id) ? String(state.values[field.id] || '') : '';
		var error = state.errors[field.id] || '';
		var hidden = !fieldVisible(field, state.values);
		var html = '<div class="vk-contract__field" data-field="' + esc(field.id) + '"' + (hidden ? ' hidden' : '') + '>';

		if (field.type === 'checkbox') {
			html += '<label class="vk-contract__check" for="' + esc(id) + '">';
			html += '<input type="checkbox" id="' + esc(id) + '" data-field-input="' + esc(field.id) + '"' + (value === '1' ? ' checked' : '') + '>';
			html += '<span>' + esc(field.label) + (field.required ? esc(STR.requiredMark) : '') + '</span></label>';
		} else {
			html += '<label for="' + esc(id) + '">' + esc(field.label) + (field.required ? esc(STR.requiredMark) : '') + '</label>';
			if (field.type === 'textarea') {
				html += '<textarea id="' + esc(id) + '" rows="4" data-field-input="' + esc(field.id) + '"' +
					(field.placeholder ? ' placeholder="' + esc(field.placeholder) + '"' : '') + '>' + esc(value) + '</textarea>';
			} else if (field.type === 'select') {
				html += '<select id="' + esc(id) + '" data-field-input="' + esc(field.id) + '">';
				html += '<option value="">انتخاب کنید…</option>';
				(field.options || []).forEach(function (option) {
					html += '<option value="' + esc(option) + '"' + (String(option) === value ? ' selected' : '') + '>' + esc(option) + '</option>';
				});
				html += '</select>';
			} else {
				html += '<input type="text" id="' + esc(id) + '" data-field-input="' + esc(field.id) + '"' +
					(field.type === 'number' ? ' inputmode="decimal"' : '') +
					(field.placeholder ? ' placeholder="' + esc(field.placeholder) + '"' : '') +
					' value="' + esc(value) + '">';
			}
		}

		html += '<p class="vk-contract__error" data-error="' + esc(field.id) + '">' + esc(error) + '</p>';
		html += '</div>';
		return html;
	}

	function previewHtml(rendered) {
		var html = '';
		if (rendered.intro) {
			html += '<p class="vk-contract__preview-intro">' + nl2br(rendered.intro) + '</p>';
		}
		(rendered.blocks || []).forEach(function (block) {
			if (block.title) {
				html += '<h4>' + esc(block.title) + '</h4>';
			}
			html += '<p>' + nl2br(block.text) + '</p>';
		});
		if (!html) {
			html += '<p class="vk-contract__muted">هنوز ماده‌ای برای نمایش نیست.</p>';
		}
		return html;
	}

	function reviewCardHtml() {
		var html = '<section class="vk-contract__card">';
		html += '<h3>' + esc(STR.reviewTitle) + '</h3>';
		html += '<p class="vk-contract__muted">' + esc(STR.reviewConfirm) + '</p>';
		if (state.fee > 0) {
			html += '<p>' + esc(STR.reviewFee) + '<strong>' + esc(faNum(state.fee)) + ' ' + esc(moneyLabel()) + '</strong></p>';
		} else {
			html += '<p class="vk-contract__muted">' + esc(STR.reviewNoFee) + '</p>';
		}

		if (state.review) {
			html += '<p>' + esc(STR.statusLabel) + ': <strong>' + esc(state.reviewLabels[state.review.status] || state.review.status) + '</strong></p>';
			if (state.review.status === 'awaiting_payment' && state.review.payment_url) {
				html += '<a class="vk-contract__btn vk-contract__btn--gold vk-contract__btn--small" href="' + esc(state.review.payment_url) + '" rel="noopener">' + esc(STR.reviewPay) + '</a>';
			}
			if (state.review.status === 'paid' || state.review.status === 'reviewed') {
				html += '<p class="vk-contract__message vk-contract__message--ok">' + esc(STR.reviewPaid) + '</p>';
			}
		} else {
			html += '<button type="button" class="vk-contract__btn vk-contract__btn--gold vk-contract__btn--small" data-action="order-review"' +
				(state.busy || !state.draftId ? ' disabled' : '') + '>' + esc(state.busy ? state.busyText : STR.reviewOrder) + '</button>';
		}
		html += '</section>';
		return html;
	}

	function historyCardHtml() {
		var html = '<section class="vk-contract__card">';
		html += '<h3>' + esc(STR.historyTitle) + '</h3>';
		if (!state.versions.length) {
			html += '<p class="vk-contract__muted">' + esc(STR.historyEmpty) + '</p>';
		} else {
			html += '<ul class="vk-contract__versions">';
			state.versions.slice().reverse().forEach(function (row) {
				var isCurrent = Number(row.v) === Number(state.version);
				html += '<li>';
				html += '<span>نسخه‌ی ' + esc(faNum(row.v)) + ' — ' + esc(faDate(row.at)) + (row.note ? ' — ' + esc(row.note) : '') + '</span>';
				html += '<span class="vk-contract__version-actions">';
				html += '<button type="button" class="vk-contract__linkbtn" data-action="view-version" data-v="' + esc(row.v) + '">' + esc(STR.historyView) + '</button>';
				if (!isCurrent) {
					html += '<button type="button" class="vk-contract__linkbtn" data-action="restore-version" data-v="' + esc(row.v) + '"' + (state.busy ? ' disabled' : '') + '>' + esc(STR.historyRestore) + '</button>';
				} else {
					html += '<span class="vk-contract__muted">' + esc(STR.historyCurrent) + '</span>';
				}
				html += '</span>';
				html += '</li>';
			});
			html += '</ul>';
		}
		html += '</section>';
		return html;
	}

	function assistantCardHtml() {
		var definition = state.template ? state.template.definition || {} : {};
		var candidates = (definition.fields || []).filter(function (field) {
			return field.type === 'textarea' || field.type === 'text';
		});
		var selected = state.assistantField;
		if (!selected && candidates.length) {
			selected = candidates[0].id;
		}

		var html = '<section class="vk-contract__card">';
		html += '<h3>' + esc(STR.assistantTitle) + '</h3>';
		html += '<p class="vk-contract__muted">' + esc(STR.assistantLead) + '</p>';

		if (candidates.length) {
			html += '<label for="vk-contract-assistant-field">' + esc(STR.assistantField) + '</label>';
			html += '<select id="vk-contract-assistant-field" data-action="assistant-field">';
			candidates.forEach(function (field) {
				html += '<option value="' + esc(field.id) + '"' + (field.id === selected ? ' selected' : '') + '>' + esc(field.label) + '</option>';
			});
			html += '</select>';
		}

		html += '<button type="button" class="vk-contract__btn vk-contract__btn--small" data-action="ask-assistant"' +
			(state.busy || !state.draftId ? ' disabled' : '') + '>' + esc(state.busy ? state.busyText : STR.assistantAsk) + '</button>';

		if (state.assistant) {
			if (state.assistant.message) {
				html += '<p class="vk-contract__muted">' + esc(state.assistant.message) + '</p>';
			}
			(state.assistant.suggestions || []).forEach(function (suggestion) {
				html += '<blockquote class="vk-contract__suggestion">' + nl2br(suggestion) + '</blockquote>';
				html += '<button type="button" class="vk-contract__linkbtn" data-action="insert-suggestion">' + esc(STR.assistantInsert) + '</button>';
			});
		}
		html += '</section>';
		return html;
	}

	/* ---------- به‌روزرسانی زنده‌ی فرم و پیش‌نمایش ---------- */

	function refreshVisibility() {
		var definition = state.template ? state.template.definition || {} : {};
		var nodes = app.querySelectorAll('.vk-contract__field[data-field]');
		for (var i = 0; i < nodes.length; i += 1) {
			var id = nodes[i].getAttribute('data-field');
			var field = fieldById(definition, id);
			nodes[i].hidden = !field || !fieldVisible(field, state.values);
		}
	}

	function refreshPreview() {
		var preview = document.getElementById('vk-contract-preview');
		if (!preview || !state.template) {
			return;
		}
		var definition = state.template.definition || {};
		var rendered = state.previewVersionData && state.previewVersionData.rendered
			? state.previewVersionData.rendered
			: renderContract(definition, state.values, { title: state.template.title, code: state.code });
		preview.innerHTML = previewHtml(rendered);
	}

	function clearFieldError(id) {
		var node = app.querySelector('[data-error="' + id + '"]');
		if (node) {
			node.textContent = '';
		}
		if (state.errors[id]) {
			delete state.errors[id];
		}
	}

	function validateStep() {
		var fields = currentStepFields();
		var errors = {};
		fields.forEach(function (field) {
			if (!fieldVisible(field, state.values)) {
				return;
			}
			var message = validateField(field, state.values);
			if (message) {
				errors[field.id] = message;
				var node = app.querySelector('[data-error="' + field.id + '"]');
				if (node) {
					node.textContent = message;
				}
			}
		});
		Object.keys(errors).forEach(function (id) {
			state.errors[id] = errors[id];
		});
		return Object.keys(errors).length === 0;
	}

	/* ---------- رویدادها ---------- */

	app.addEventListener('input', function (event) {
		var target = event.target;
		if (!target || !target.getAttribute) {
			return;
		}
		var fieldId = target.getAttribute('data-field-input');
		if (!fieldId) {
			return;
		}
		state.values[fieldId] = target.type === 'checkbox' ? (target.checked ? '1' : '') : target.value;
		state.previewVersionData = null;
		state.previewVersion = 0;
		clearFieldError(fieldId);
		refreshVisibility();
		refreshPreview();
	});

	app.addEventListener('change', function (event) {
		var target = event.target;
		if (!target || !target.getAttribute) {
			return;
		}
		if (target.getAttribute('data-action') === 'assistant-field') {
			state.assistantField = target.value;
			return;
		}
		var fieldId = target.getAttribute('data-field-input');
		if (!fieldId) {
			return;
		}
		state.values[fieldId] = target.type === 'checkbox' ? (target.checked ? '1' : '') : target.value;
		clearFieldError(fieldId);
		refreshVisibility();
		refreshPreview();
	});

	app.addEventListener('click', function (event) {
		var actionNode = event.target && event.target.closest ? event.target.closest('[data-action]') : null;
		if (!actionNode) {
			return;
		}
		var action = actionNode.getAttribute('data-action');

		if (action === 'open-template') {
			openTemplate(actionNode.getAttribute('data-id'));
		} else if (action === 'open-draft') {
			openDraft(actionNode.getAttribute('data-id'));
		} else if (action === 'back-panel') {
			state.view = 'panel';
			state.previewVersionData = null;
			setMessage('', '');
			refreshDraftList();
			render();
		} else if (action === 'go-step') {
			state.stepIndex = Math.max(0, Math.min(stepIds().length - 1, Number(actionNode.getAttribute('data-index')) || 0));
			setMessage('', '');
			render();
		} else if (action === 'prev-step') {
			state.stepIndex = Math.max(0, state.stepIndex - 1);
			setMessage('', '');
			render();
		} else if (action === 'next-step') {
			if (!validateStep()) {
				setMessage('موارد مشخص‌شده در این مرحله را اصلاح کنید.', 'error');
				render();
				return;
			}
			state.stepIndex = Math.min(stepIds().length - 1, state.stepIndex + 1);
			setMessage('', '');
			render();
		} else if (action === 'save') {
			saveDraft();
		} else if (action === 'order-review') {
			orderReview();
		} else if (action === 'view-version') {
			viewVersion(Number(actionNode.getAttribute('data-v')) || 0);
		} else if (action === 'restore-version') {
			restoreVersion(Number(actionNode.getAttribute('data-v')) || 0);
		} else if (action === 'close-version') {
			state.previewVersion = 0;
			state.previewVersionData = null;
			render();
		} else if (action === 'export-pdf') {
			if (state.draftId) {
				window.open(baseUrl + '?draft=' + state.draftId + '&print=pdf', '_blank', 'noopener');
			}
		} else if (action === 'ask-assistant') {
			askAssistant();
		} else if (action === 'insert-suggestion') {
			var blocks = actionNode.parentNode ? actionNode.parentNode.querySelectorAll('.vk-contract__suggestion') : [];
			var index = 0;
			var buttons = actionNode.parentNode ? actionNode.parentNode.querySelectorAll('[data-action="insert-suggestion"]') : [];
			for (var i = 0; i < buttons.length; i += 1) {
				if (buttons[i] === actionNode) {
					index = i;
					break;
				}
			}
			if (blocks[index]) {
				insertSuggestion(blocks[index].textContent || '');
			}
		}
	});

	/* ---------- شروع ---------- */

	if (DATA.activeDraft) {
		applyDraft(DATA.activeDraft);
		state.view = 'builder';
		state.stepIndex = 0;
	} else if (DATA.activeTemplateId) {
		openTemplate(DATA.activeTemplateId);
	} else {
		state.view = 'panel';
	}

	render();
})();
