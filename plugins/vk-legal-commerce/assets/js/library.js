/* کتابخانه‌ی دیجیتال و آکادمی VK Legal Commerce — ارتباط با REST با nonce */
(function () {
	'use strict';

	if (typeof window.VK_LIBRARY === 'undefined') {
		return;
	}

	var rest = window.VK_LIBRARY.rest;
	var nonce = window.VK_LIBRARY.nonce;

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

	function say(node, text, isError) {
		if (!node) {
			return;
		}
		node.textContent = text;
		node.style.color = isError ? '#a32b2b' : '#1b6b3a';
	}

	function clear(node) {
		while (node && node.firstChild) {
			node.removeChild(node.firstChild);
		}
	}

	function el(tag, className, text) {
		var node = document.createElement(tag);
		if (className) {
			node.className = className;
		}
		if (text !== undefined && text !== null) {
			node.textContent = text;
		}
		return node;
	}

	function percentText(value) {
		try {
			return Number(value).toLocaleString('fa-IR');
		} catch (error) {
			return String(value);
		}
	}

	/* ---------- فعال‌سازی کد خرید ---------- */

	var licenseForm = document.querySelector('[data-vk-license-form]');
	var licenseStatus = document.querySelector('[data-vk-license-status]');
	if (licenseForm) {
		licenseForm.addEventListener('submit', function (event) {
			event.preventDefault();
			var input = licenseForm.querySelector('input[name="license_key"]');
			var key = input ? input.value.trim() : '';
			if (!key) {
				say(licenseStatus, 'کد فعال‌سازی را وارد کنید.', true);
				return;
			}
			say(licenseStatus, 'در حال بررسی کد…', false);
			request('/library/activate', { method: 'POST', body: { license_key: key } })
				.then(function () {
					say(licenseStatus, 'کد فعال شد؛ در حال بارگذاری کتابخانه…', false);
					window.setTimeout(function () {
						window.location.reload();
					}, 700);
				})
				.catch(function (error) {
					say(licenseStatus, error.message, true);
				});
		});
	}

	/* ---------- کتابخانه‌ی شخصی ---------- */

	var reader = document.querySelector('[data-vk-reader]');

	document.querySelectorAll('[data-vk-item-read]').forEach(function (button) {
		button.addEventListener('click', function () {
			var id = button.getAttribute('data-vk-item-read');
			var card = button.closest('[data-vk-library-item]');
			var status = card ? card.querySelector('[data-vk-item-status]') : null;
			say(status, 'در حال بارگذاری متن…', false);
			request('/library/items/' + encodeURIComponent(id))
				.then(function (item) {
					say(status, '', false);
					if (!reader) {
						return;
					}
					clear(reader);
					reader.appendChild(el('h3', '', item.title));
					reader.appendChild(el('p', 'vk-library__muted', (item.kind_label || '') + ' — نسخه ' + (item.version || '')));
					var body = el('div', 'vk-library__content');
					body.innerHTML = item.content || '';
					reader.appendChild(body);
					reader.scrollIntoView({ behavior: 'smooth', block: 'start' });
				})
				.catch(function (error) {
					say(status, error.message, true);
				});
		});
	});

	document.querySelectorAll('[data-vk-item-download]').forEach(function (button) {
		button.addEventListener('click', function () {
			var id = button.getAttribute('data-vk-item-download');
			var card = button.closest('[data-vk-library-item]');
			var status = card ? card.querySelector('[data-vk-item-status]') : null;
			say(status, 'در حال ساخت لینک دانلود امن…', false);
			request('/library/items/' + encodeURIComponent(id) + '/download-link', { method: 'POST' })
				.then(function (json) {
					say(status, 'لینک دانلود ساخته شد و باز می‌شود.', false);
					window.location.assign(json.url);
				})
				.catch(function (error) {
					say(status, error.message, true);
				});
		});
	});

	/* ---------- آکادمی ---------- */

	var courseView = document.querySelector('[data-vk-course-view]');
	var lessonView = document.querySelector('[data-vk-lesson-view]');

	function loadCourse(courseId) {
		if (!courseView) {
			return;
		}
		clear(courseView);
		courseView.appendChild(el('p', 'vk-library__muted', 'در حال بارگذاری دوره…'));
		request('/academy/courses/' + encodeURIComponent(courseId))
			.then(renderCourse)
			.catch(function (error) {
				clear(courseView);
				courseView.appendChild(el('p', 'vk-library__status', error.message));
			});
	}

	function renderCourse(course) {
		if (!courseView) {
			return;
		}
		clear(courseView);
		courseView.appendChild(el('h3', '', course.title));
		if (course.summary) {
			courseView.appendChild(el('p', '', course.summary));
		}

		var progress = course.progress || {};
		var bar = el('div', 'vk-library__progress');
		bar.setAttribute('aria-label', 'پیشرفت دوره');
		var fill = document.createElement('span');
		fill.style.width = Math.max(0, Math.min(100, Number(progress.percent) || 0)) + '%';
		bar.appendChild(fill);
		courseView.appendChild(bar);
		courseView.appendChild(
			el('p', 'vk-library__muted', 'پیشرفت: ' + percentText(progress.percent || 0) + '٪ — ' + percentText(progress.completed || 0) + ' از ' + percentText(progress.total || 0) + ' درس')
		);

		if (course.description) {
			var desc = el('div', 'vk-library__content');
			desc.innerHTML = course.description;
			courseView.appendChild(desc);
		}

		var list = el('ul', 'vk-library__items');
		(course.lessons || []).forEach(function (lesson) {
			var li = el('li', 'vk-library__item');
			li.appendChild(el('h4', '', lesson.title));
			var meta = [];
			if (lesson.duration) {
				meta.push(lesson.duration);
			}
			if (lesson.quiz_count > 0) {
				meta.push('آزمون دارد');
			}
			if (lesson.completed) {
				meta.push('کامل شده');
			} else if (lesson.quiz_passed) {
				meta.push('آزمون قبول شده');
			}
			if (meta.length) {
				li.appendChild(el('p', 'vk-library__muted', meta.join(' — ')));
			}
			var actions = el('div', 'vk-library__actions');
			var open = el('button', '', lesson.completed ? 'مرور درس' : 'شروع درس');
			open.type = 'button';
			open.addEventListener('click', function () {
				loadLesson(course.id, lesson.id);
			});
			actions.appendChild(open);
			li.appendChild(actions);
			list.appendChild(li);
		});
		courseView.appendChild(list);

		if (course.certificate) {
			renderCertificate(course.certificate);
		} else if (progress.eligible) {
			var certButton = el('button', '', 'دریافت گواهی پایان دوره');
			certButton.type = 'button';
			certButton.addEventListener('click', function () {
				request('/academy/courses/' + encodeURIComponent(course.id) + '/certificate')
					.then(renderCertificate)
					.catch(function (error) {
						alert(error.message);
					});
			});
			courseView.appendChild(certButton);
		}
	}

	function renderCertificate(certificate) {
		if (!courseView) {
			return;
		}
		var box = el('div', 'vk-library__certificate');
		box.appendChild(el('h4', '', 'گواهی پایان دوره'));
		box.appendChild(el('p', '', 'دارنده: ' + (certificate.holder_name || '')));
		box.appendChild(el('p', '', 'دوره: ' + (certificate.course_title || '')));
		box.appendChild(el('p', '', 'کد گواهی: ' + (certificate.code || '')));
		box.appendChild(el('p', 'vk-library__muted', 'تاریخ صدور: ' + (certificate.issued_at || '')));
		courseView.appendChild(box);
	}

	function loadLesson(courseId, lessonId) {
		if (!lessonView) {
			return;
		}
		clear(lessonView);
		lessonView.appendChild(el('p', 'vk-library__muted', 'در حال بارگذاری درس…'));
		request('/academy/courses/' + encodeURIComponent(courseId) + '/lessons/' + encodeURIComponent(lessonId))
			.then(function (lesson) {
				renderLesson(courseId, lesson);
			})
			.catch(function (error) {
				clear(lessonView);
				lessonView.appendChild(el('p', 'vk-library__status', error.message));
			});
	}

	function renderLesson(courseId, lesson) {
		if (!lessonView) {
			return;
		}
		clear(lessonView);
		lessonView.appendChild(el('h3', '', lesson.title));
		if (lesson.duration) {
			lessonView.appendChild(el('p', 'vk-library__muted', lesson.duration));
		}
		if (lesson.video && lesson.video.url) {
			var video = document.createElement('video');
			video.controls = true;
			video.playsInline = true;
			video.preload = 'metadata';
			video.src = lesson.video.url;
			lessonView.appendChild(video);
		}
		if (lesson.attachment && lesson.attachment.url) {
			var att = document.createElement('a');
			att.href = lesson.attachment.url;
			att.target = '_blank';
			att.rel = 'noopener';
			att.textContent = 'دریافت ضمیمه: ' + (lesson.attachment.name || '');
			att.className = 'vk-library__attachment';
			lessonView.appendChild(el('p', '')).appendChild(att);
		}
		var content = el('div', 'vk-library__content');
		content.innerHTML = lesson.content || '';
		lessonView.appendChild(content);

		var status = el('p', 'vk-library__status');
		lessonView.appendChild(status);

		if (lesson.quiz && lesson.quiz.questions && lesson.quiz.questions.length) {
			var quizBox = el('form', 'vk-library__quiz');
			quizBox.appendChild(el('h4', '', 'آزمون درس'));
			quizBox.appendChild(el('p', 'vk-library__muted', 'نمره‌ی قبولی: ' + percentText(lesson.quiz.pass_score) + '٪' + (lesson.quiz.passed ? ' — قبول شده' : '')));
			lesson.quiz.questions.forEach(function (question, qIndex) {
				var fieldset = document.createElement('fieldset');
				fieldset.appendChild(el('legend', '', question.prompt));
				(question.options || []).forEach(function (option, oIndex) {
					var label = document.createElement('label');
					var radio = document.createElement('input');
					radio.type = 'radio';
					radio.name = 'q_' + question.id;
					radio.value = String(oIndex);
					radio.required = true;
					label.appendChild(radio);
					label.appendChild(document.createTextNode(' ' + option));
					fieldset.appendChild(label);
				});
				quizBox.appendChild(fieldset);
			});
			var submit = el('button', '', 'ارسال پاسخ‌ها');
			submit.type = 'submit';
			quizBox.appendChild(submit);
			quizBox.addEventListener('submit', function (event) {
				event.preventDefault();
				var answers = {};
				lesson.quiz.questions.forEach(function (question) {
					var checked = quizBox.querySelector('input[name="q_' + question.id + '"]:checked');
					if (checked) {
						answers[question.id] = Number(checked.value);
					}
				});
				say(status, 'در حال بررسی پاسخ‌ها…', false);
				request('/academy/courses/' + encodeURIComponent(courseId) + '/lessons/' + encodeURIComponent(lesson.id) + '/quiz', {
					method: 'POST',
					body: { answers: answers }
				})
					.then(function (json) {
						var result = json.result || {};
						say(status, (result.passed ? 'قبول شدید' : 'قبول نشدید') + ' — نمره: ' + percentText(result.score || 0) + '٪ (' + percentText(result.correct || 0) + ' از ' + percentText(result.total || 0) + ')', !result.passed);
						loadCourse(courseId);
					})
					.catch(function (error) {
						say(status, error.message, true);
					});
			});
			lessonView.appendChild(quizBox);
		}

		if (!lesson.completed && (!lesson.quiz || lesson.quiz.passed)) {
			var completeButton = el('button', '', 'علامت‌گذاری به‌عنوان تکمیل‌شده');
			completeButton.type = 'button';
			completeButton.addEventListener('click', function () {
				say(status, 'در حال ثبت پیشرفت…', false);
				request('/academy/courses/' + encodeURIComponent(courseId) + '/lessons/' + encodeURIComponent(lesson.id) + '/complete', { method: 'POST' })
					.then(function () {
						say(status, 'درس تکمیل شد.', false);
						loadCourse(courseId);
						loadLesson(courseId, lesson.id);
					})
					.catch(function (error) {
						say(status, error.message, true);
					});
			});
			lessonView.appendChild(completeButton);
		}
	}

	document.querySelectorAll('[data-vk-course-open]').forEach(function (button) {
		button.addEventListener('click', function () {
			loadCourse(button.getAttribute('data-vk-course-open'));
		});
	});
})();
