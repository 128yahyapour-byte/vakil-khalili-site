/* پنل مشتری VK Legal Commerce — ارتباط با REST با nonce و بدون کتابخانه‌ی بیرونی */
(function () {
	'use strict';

	var data = document.getElementById('vk-portal-data');
	if (!data || typeof window.VK_PORTAL === 'undefined') {
		return;
	}

	var rest = window.VK_PORTAL.rest;
	var nonce = window.VK_PORTAL.nonce;

	function faNumber(value) {
		try {
			return Number(value).toLocaleString('fa-IR');
		} catch (error) {
			return String(value);
		}
	}

	/* بخش‌های متصل به ووکامرس (خریدها و فاکتورها) وقتی ووکامرس فعال است */
	document.querySelectorAll('[data-vk-fetch]').forEach(function (note) {
		var field = note.getAttribute('data-vk-fetch');
		request('/portal/' + field)
			.then(function (json) {
				if (!json.items || !json.items.length) {
					note.textContent = 'موردی ثبت نشده است.';
					return;
				}
				var list = document.createElement('ul');
				list.className = 'vk-portal__list';
				json.items.forEach(function (item) {
					var li = document.createElement('li');
					var label = item.number ? '#' + item.number : '#' + item.id;
					li.textContent = label + ' — ' + faNumber(item.total) + ' — ' + item.status +
						(item.date ? ' — ' + item.date.slice(0, 10) : '');
					if (item.url) {
						li.appendChild(document.createTextNode(' '));
						var link = document.createElement('a');
						link.href = item.url;
						link.textContent = 'مشاهده';
						li.appendChild(link);
					}
					list.appendChild(li);
				});
				note.replaceWith(list);
			})
			.catch(function (error) {
				note.textContent = error.message;
			});
	});

	function request(path, options) {
		options = options || {};
		return fetch(rest + path, {
			method: options.method || 'GET',
			credentials: 'same-origin',
			headers: {
				'X-WP-Nonce': nonce,
				'Content-Type': 'application/json'
			},
			body: options.body ? JSON.stringify(options.body) : undefined
		}).then(function (res) {
			return res.json().then(function (json) {
				if (!res.ok) {
					var message = json && json.message ? json.message : 'خطا در ارتباط با سرور';
					return Promise.reject(new Error(message));
				}
				return json;
			});
		});
	}

	function say(box, text, isError) {
		if (!box) return;
		box.textContent = text;
		box.style.color = isError ? '#a32b2b' : '#1b6b3a';
	}

	/* ساخت لینک دانلود زمان‌دار برای فایل‌های مالک */
	document.querySelectorAll('[data-vk-file-link]').forEach(function (button) {
		button.addEventListener('click', function () {
			var id = button.getAttribute('data-vk-file-link');
			var box = document.querySelector('[data-vk-link-box="' + id + '"]');
			say(box, 'در حال ساخت لینک…', false);
			request('/portal/files/' + id + '/link', { method: 'POST' })
				.then(function (json) {
					var link = document.createElement('a');
					link.href = json.url;
					link.textContent = 'دانلود (' + json.expires_at.replace('T', ' ').slice(0, 16) + ' UTC)';
					box.textContent = '';
					box.appendChild(link);
				})
				.catch(function (error) {
					say(box, error.message, true);
				});
		});
	});

	/* خوانده‌شدن اعلان‌ها */
	var notificationsRead = document.getElementById('vk-portal-notifications-read');
	if (notificationsRead) {
		notificationsRead.addEventListener('click', function () {
			request('/portal/notifications/read', { method: 'POST', body: {} })
				.then(function () {
					document.querySelectorAll('.vk-portal__notification.is-unread').forEach(function (item) {
						item.classList.remove('is-unread');
					});
					notificationsRead.textContent = 'خوانده شد';
					notificationsRead.disabled = true;
				})
				.catch(function (error) {
					say(notificationsRead, error.message, true);
				});
		});
	}

	/* ارسال پیام به دفتر */
	var messageForm = document.getElementById('vk-portal-message-form');
	if (messageForm) {
		messageForm.addEventListener('submit', function (event) {
			event.preventDefault();
			var body = document.getElementById('vk-portal-message-body').value.trim();
			var status = document.getElementById('vk-portal-message-status');
			if (body.length < 2) {
				say(status, 'متن پیام را بنویسید.', true);
				return;
			}
			request('/portal/messages', { method: 'POST', body: { body: body } })
				.then(function () {
					say(status, 'پیام ثبت شد؛ پرسش‌های بعدی را در همین رشته بنویسید.', false);
					document.getElementById('vk-portal-message-body').value = '';
					var list = document.querySelector('.vk-portal__list');
					if (list) {
						var item = document.createElement('li');
						item.className = 'vk-portal__message vk-portal__message--client';
						var strong = document.createElement('strong');
						strong.textContent = 'شما';
						item.appendChild(strong);
						var p = document.createElement('p');
						p.textContent = body;
						item.appendChild(p);
						list.appendChild(item);
					}
				})
				.catch(function (error) {
					say(status, error.message, true);
				});
		});
	}

	/* بستن نشست‌های دیگر */
	var revoke = document.getElementById('vk-portal-sessions-revoke');
	if (revoke) {
		revoke.addEventListener('click', function () {
			var status = document.getElementById('vk-portal-sessions-status');
			request('/portal/security/sessions/revoke', { method: 'POST' })
				.then(function () {
					say(status, 'نشست‌های دیگر بسته شد.', false);
				})
				.catch(function (error) {
					say(status, error.message, true);
				});
		});
	}

	/* تغییر گذرواژه */
	var passwordForm = document.getElementById('vk-portal-password-form');
	if (passwordForm) {
		passwordForm.addEventListener('submit', function (event) {
			event.preventDefault();
			var current = document.getElementById('vk-portal-pass-current').value;
			var next = document.getElementById('vk-portal-pass-new').value;
			var status = document.getElementById('vk-portal-password-status');
			request('/portal/security/password', {
				method: 'POST',
				body: { current_password: current, new_password: next }
			})
				.then(function (json) {
					say(status, json.message, false);
				})
				.catch(function (error) {
					say(status, error.message, true);
				});
		});
	}

	/* ساخت سازمان */
	var orgForm = document.getElementById('vk-portal-org-create');
	if (orgForm) {
		orgForm.addEventListener('submit', function (event) {
			event.preventDefault();
			var name = document.getElementById('vk-portal-org-name').value.trim();
			var status = document.getElementById('vk-portal-org-status');
			request('/portal/organizations', { method: 'POST', body: { name: name } })
				.then(function () {
					say(status, 'سازمان ساخته شد؛ صفحه را دوباره باز کنید.', false);
					window.location.reload();
				})
				.catch(function (error) {
					say(status, error.message, true);
				});
		});
	}

	/* مدیریت سازمان: سهمیه، افزودن عضو، حذف عضو */
	document.querySelectorAll('[data-vk-org-quota]').forEach(function (form) {
		form.addEventListener('submit', function (event) {
			event.preventDefault();
			var orgId = form.getAttribute('data-vk-org-quota');
			var amount = form.querySelector('input').value;
			var period = form.querySelector('select').value;
			var box = form.querySelector('.vk-portal__linkbox');
			request('/portal/organizations/' + orgId + '/quota', {
				method: 'PATCH',
				body: { amount: Number(amount), period: period }
			})
				.then(function () {
					say(box, 'سهمیه ذخیره شد.', false);
				})
				.catch(function (error) {
					say(box, error.message, true);
				});
		});
	});

	document.querySelectorAll('[data-vk-org-add]').forEach(function (form) {
		form.addEventListener('submit', function (event) {
			event.preventDefault();
			var orgId = form.getAttribute('data-vk-org-add');
			var email = form.querySelector('input').value.trim();
			var role = form.querySelector('select').value;
			var box = form.querySelector('.vk-portal__linkbox');
			request('/portal/organizations/' + orgId + '/members', {
				method: 'POST',
				body: { email: email, role: role }
			})
				.then(function () {
					say(box, 'عضو اضافه شد.', false);
					window.location.reload();
				})
				.catch(function (error) {
					say(box, error.message, true);
				});
		});
	});

	document.querySelectorAll('[data-vk-org-remove]').forEach(function (button) {
		button.addEventListener('click', function () {
			if (!window.confirm('این عضو از سازمان حذف شود؟')) {
				return;
			}
			request(
				'/portal/organizations/' + button.getAttribute('data-vk-org-remove') +
				'/members/' + button.getAttribute('data-vk-member'),
				{ method: 'DELETE' }
			)
				.then(function () {
					window.location.reload();
				})
				.catch(function (error) {
					window.alert(error.message);
				});
		});
	});
})();
